"""RAG + Gemini chat service (AI-03 / AI-04)."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import HTTPException

from app.config import settings
from app.schemas import ChatHistoryItem
from rag.retriever import KnowledgeRetriever

logger = logging.getLogger(__name__)


class ChatService:
    def __init__(self) -> None:
        self.retriever = KnowledgeRetriever(
            kb_path=settings.kb_path,
            index_path=settings.rag_index_path,
            meta_path=settings.rag_meta_path,
            embedding_model=settings.gemini_embedding_model,
            embedding_dim=settings.embedding_dim,
        )
        self._system_prompt: str = ""
        self._clients: dict[tuple[str, int], Any] = {}

    @property
    def is_loaded(self) -> bool:
        return self.retriever.is_loaded and bool(self._system_prompt)

    def load(self) -> None:
        self.retriever.load()
        self._system_prompt = settings.prompt_path.read_text(encoding="utf-8").strip()

    def _get_client(self, api_key: str, timeout_ms: int) -> Any:
        cache_key = (api_key, timeout_ms)
        client = self._clients.get(cache_key)
        if client is None:
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
            self._clients[cache_key] = client
        return client

    def _retrieve_docs(
        self,
        message: str,
        history: list[ChatHistoryItem] | None = None,
        top_k: int = 4,
    ) -> list[dict[str, Any]]:
        last_user_msg = ""
        for item in reversed(history or []):
            if item.role == "user" and item.content.strip():
                last_user_msg = item.content.strip()
                break

        if last_user_msg and len(message.split()) <= 6:
            combined_query = f"{last_user_msg} {message}".strip()
            docs = self.retriever.retrieve(combined_query, top_k=top_k)
            if len(docs) >= 2:
                return docs
            standalone_docs = self.retriever.retrieve(message, top_k=top_k)
            merged_by_id: dict[str, dict[str, Any]] = {}
            for doc in [*docs, *standalone_docs]:
                doc_id = doc["id"]
                existing = merged_by_id.get(doc_id)
                if existing is None or doc.get("score", 0.0) > existing.get("score", 0.0):
                    merged_by_id[doc_id] = doc
            return sorted(
                merged_by_id.values(),
                key=lambda item: item.get("score", 0.0),
                reverse=True,
            )[:top_k]

        return self.retriever.retrieve(message, top_k=top_k)

    def _normalize_history_turns(
        self,
        user_prompt: str,
        history: list[ChatHistoryItem] | None = None,
    ) -> list[tuple[str, str]]:
        turns: list[tuple[str, str]] = []

        for item in (history or [])[-6:]:
            text = item.content.strip()
            if not text:
                continue
            gemini_role = "model" if item.role == "assistant" else "user"
            if not turns and gemini_role == "model":
                continue
            if turns and turns[-1][0] == gemini_role:
                prev_role, prev_text = turns[-1]
                turns[-1] = (prev_role, f"{prev_text}\n{text}")
            else:
                turns.append((gemini_role, text))

        if turns and turns[-1][0] == "user":
            prev_role, prev_text = turns[-1]
            turns[-1] = (prev_role, f"{prev_text}\n\n{user_prompt}")
        else:
            turns.append(("user", user_prompt))

        return turns

    def _build_contents(
        self,
        user_prompt: str,
        history: list[ChatHistoryItem] | None = None,
    ) -> list[Any]:
        from google.genai import types

        turns = self._normalize_history_turns(user_prompt=user_prompt, history=history)
        return [
            types.Content(
                role=role,
                parts=[types.Part.from_text(text=text)],
            )
            for role, text in turns
        ]

    def _build_context_block(self, docs: list[dict[str, Any]]) -> str:
        if not docs:
            return "(Tidak ada dokumen FAQ/produk yang cocok.)"
        return "\n".join(f"- [{d['id']}] {d['content']}" for d in docs)

    def _fallback_answer(
        self,
        message: str,
        intent: str | None,
        docs: list[dict[str, Any]],
    ) -> str:
        if intent == "keluhan":
            return (
                "Mohon maaf atas kendala yang kakak alami. Silakan hubungi langsung Owner "
                "Sagumi dengan menyertakan kode referensi pesanan (SGM-...) agar segera dibantu."
            )
        if docs:
            top_lines = " ".join(d["content"] for d in docs[:2])
            return f"{top_lines} (Mode fallback lokal — isi GEMINI_API_KEY di .env untuk jawaban generatif.)"
        return (
            "Maaf kak, saya hanya dapat membantu pertanyaan seputar produk sagu, pemesanan, "
            "dan pelacakan pesanan UMKM Sagumi."
        )

    def generate_reply(
        self,
        message: str,
        intent: str | None = None,
        history: list[ChatHistoryItem] | None = None,
        api_key_override: str | None = None,
    ) -> tuple[str, list[str]]:
        docs = self._retrieve_docs(message, history=history, top_k=4)
        sources = [d["id"] for d in docs]

        api_key = settings.gemini_api_key if api_key_override is None else api_key_override.strip()

        if api_key_override is None and not settings.has_gemini_key:
            return self._fallback_answer(message, intent, docs), sources

        try:
            if not api_key:
                raise RuntimeError("Missing Gemini API key")

            from google.genai import types

            timeout_ms = max(1000, int(settings.gemini_timeout_seconds * 1000))
            client = self._get_client(api_key=api_key, timeout_ms=timeout_ms)
            context_block = self._build_context_block(docs)

            user_prompt = (
                f"Intent terdeteksi: {intent or 'tidak_diketahui'}\n"
                f"KONTEKS SAGUMI:\n{context_block}\n\n"
                f"Pertanyaan pelanggan: {message}"
            )
            contents = self._build_contents(user_prompt=user_prompt, history=history)

            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=self._system_prompt,
                    temperature=0.3,
                ),
            )
            answer = (response.text or "").strip()
            if not answer:
                raise RuntimeError("Empty response from Gemini API")
            return answer, sources
        except Exception as exc:
            logger.exception("Gemini generation failed: %s", exc)
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "AI_SERVICE_UNAVAILABLE",
                    "message": "Layanan AI sedang tidak tersedia, silakan coba beberapa saat lagi.",
                },
            ) from exc


chat_service = ChatService()
