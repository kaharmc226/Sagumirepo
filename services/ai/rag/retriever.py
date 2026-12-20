"""Embedding + FAISS knowledge base retriever with disk cache and TF-IDF fallback (AI-09)."""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Callable, Literal

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from training.preprocess import normalize_indonesian_text

try:
    import faiss
except ImportError:  # pragma: no cover - optional fallback if faiss-cpu is absent
    faiss = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

DEFAULT_KB_PATH = settings.kb_path
DEFAULT_FAISS_MIN_SCORE = 0.45
DEFAULT_TFIDF_MIN_SCORE = 0.08

EmbedFn = Callable[[list[str], str], np.ndarray]


class KnowledgeRetriever:
    """FAISS vector retriever (Gemini embeddings) with automatic TF-IDF fallback."""

    def __init__(
        self,
        kb_path: Path = DEFAULT_KB_PATH,
        index_path: Path | None = None,
        meta_path: Path | None = None,
        embedding_model: str | None = None,
        embedding_dim: int | None = None,
        use_faiss: bool = True,
        embed_fn: EmbedFn | None = None,
    ) -> None:
        self.kb_path = kb_path
        self.index_path = index_path or settings.rag_index_path
        self.meta_path = meta_path or settings.rag_meta_path
        self.embedding_model = embedding_model or settings.gemini_embedding_model
        self.embedding_dim = embedding_dim or settings.embedding_dim
        self.use_faiss = use_faiss
        self._embed_fn = embed_fn

        self.documents: list[dict[str, Any]] = []
        self.backend: Literal["faiss", "tfidf", "unloaded"] = "unloaded"

        self._tfidf_vectorizer: TfidfVectorizer | None = None
        self._tfidf_matrix = None
        self._faiss_index = None
        self._clients: dict[tuple[str, int], Any] = {}

    @property
    def is_loaded(self) -> bool:
        if not self.documents:
            return False
        if self.backend == "faiss":
            return self._faiss_index is not None
        if self.backend == "tfidf":
            return self._tfidf_matrix is not None
        return False

    def _compute_kb_hash(self, raw_bytes: bytes) -> str:
        hasher = hashlib.sha256()
        hasher.update(raw_bytes)
        hasher.update(self.embedding_model.encode("utf-8"))
        hasher.update(str(self.embedding_dim).encode("utf-8"))
        return hasher.hexdigest()

    def _get_gemini_client(self) -> Any:
        timeout_ms = max(2000, int(min(settings.gemini_timeout_seconds, 10.0) * 1000))
        cache_key = (settings.gemini_api_key, timeout_ms)
        client = self._clients.get(cache_key)
        if client is None:
            from google import genai
            from google.genai import types

            client = genai.Client(
                api_key=settings.gemini_api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
            self._clients[cache_key] = client
        return client

    def _embed_texts(self, texts: list[str], task_type: str) -> np.ndarray:
        if self._embed_fn is not None:
            vectors = self._embed_fn(texts, task_type)
            return np.ascontiguousarray(vectors, dtype=np.float32)

        from google.genai import types

        client = self._get_gemini_client()
        response = client.models.embed_content(
            model=self.embedding_model,
            contents=texts,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=self.embedding_dim,
            ),
        )
        rows = [item.values for item in response.embeddings]
        return np.ascontiguousarray(rows, dtype=np.float32)

    def _fit_tfidf(self) -> None:
        corpus = [
            normalize_indonesian_text(f"{doc.get('title', '')} {doc.get('content', '')}")
            for doc in self.documents
        ]
        self._tfidf_vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
        self._tfidf_matrix = self._tfidf_vectorizer.fit_transform(corpus)

    def _can_use_cached_faiss(self, kb_hash: str) -> bool:
        if not (self.index_path.exists() and self.meta_path.exists()):
            return False
        try:
            meta = json.loads(self.meta_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return False
        return (
            meta.get("kb_hash") == kb_hash
            and meta.get("doc_count") == len(self.documents)
            and meta.get("embedding_model") == self.embedding_model
            and meta.get("embedding_dim") == self.embedding_dim
        )

    def _load_or_build_faiss(self, kb_hash: str, force_rebuild: bool) -> bool:
        if not self.use_faiss or faiss is None:
            return False

        if not force_rebuild and self._can_use_cached_faiss(kb_hash):
            try:
                index = faiss.read_index(str(self.index_path))
                if int(index.ntotal) == len(self.documents):
                    self._faiss_index = index
                    self.backend = "faiss"
                    logger.info("Loaded cached FAISS index (%d docs) from %s", index.ntotal, self.index_path)
                    return True
            except Exception as exc:
                logger.warning("Failed to read cached FAISS index (%s); rebuilding.", exc)

        if self._embed_fn is None and not settings.has_gemini_key:
            logger.info("GEMINI_API_KEY not configured; using TF-IDF RAG fallback.")
            return False

        try:
            doc_texts = [
                f"{doc.get('title', '')}: {doc.get('content', '')}".strip(": ")
                for doc in self.documents
            ]
            matrix = self._embed_texts(doc_texts, task_type="RETRIEVAL_DOCUMENT")
            if matrix.ndim != 2 or matrix.shape[0] != len(self.documents):
                raise ValueError(f"Unexpected embedding matrix shape: {matrix.shape}")

            faiss.normalize_L2(matrix)
            index = faiss.IndexFlatIP(int(matrix.shape[1]))
            index.add(matrix)

            self.index_path.parent.mkdir(parents=True, exist_ok=True)
            faiss.write_index(index, str(self.index_path))
            meta_payload = {
                "kb_hash": kb_hash,
                "doc_count": len(self.documents),
                "embedding_model": self.embedding_model,
                "embedding_dim": int(matrix.shape[1]),
            }
            self.meta_path.write_text(json.dumps(meta_payload, indent=2), encoding="utf-8")

            self._faiss_index = index
            self.backend = "faiss"
            logger.info(
                "Built FAISS index (%d docs, %dd) using %s",
                index.ntotal,
                matrix.shape[1],
                self.embedding_model,
            )
            return True
        except Exception as exc:
            logger.warning("FAISS embedding build failed (%s); falling back to TF-IDF.", exc)
            return False

    def load(self, force_rebuild: bool = False) -> None:
        raw_bytes = self.kb_path.read_bytes()
        self.documents = json.loads(raw_bytes.decode("utf-8"))
        self._fit_tfidf()
        self._faiss_index = None

        kb_hash = self._compute_kb_hash(raw_bytes)
        if not self._load_or_build_faiss(kb_hash=kb_hash, force_rebuild=force_rebuild):
            self.backend = "tfidf"

    def _retrieve_tfidf(
        self,
        query: str,
        top_k: int = 4,
        min_score: float | None = None,
    ) -> list[dict[str, Any]]:
        if self._tfidf_vectorizer is None or self._tfidf_matrix is None:
            return []

        norm_query = normalize_indonesian_text(query)
        if not norm_query:
            return []

        threshold = DEFAULT_TFIDF_MIN_SCORE if min_score is None else min_score
        q_vec = self._tfidf_vectorizer.transform([norm_query])
        scores = cosine_similarity(q_vec, self._tfidf_matrix).ravel()
        top_indices = np.argsort(scores)[::-1][:top_k]

        results: list[dict[str, Any]] = []
        for idx in top_indices:
            score = float(scores[idx])
            if score < threshold:
                continue
            doc = self.documents[int(idx)]
            results.append({**doc, "score": round(score, 4)})
        return results

    def _retrieve_faiss(
        self,
        query: str,
        top_k: int = 4,
        min_score: float | None = None,
    ) -> list[dict[str, Any]]:
        if self._faiss_index is None or faiss is None:
            return self._retrieve_tfidf(query, top_k=top_k, min_score=min_score)

        cleaned = query.strip()
        if not cleaned:
            return []

        threshold = DEFAULT_FAISS_MIN_SCORE if min_score is None else min_score
        q_vec = self._embed_texts([cleaned], task_type="RETRIEVAL_QUERY")
        if q_vec.ndim != 2 or q_vec.shape[0] != 1:
            raise ValueError(f"Unexpected query embedding shape: {q_vec.shape}")
        faiss.normalize_L2(q_vec)

        k = min(top_k, len(self.documents))
        scores, indices = self._faiss_index.search(q_vec, k)

        results: list[dict[str, Any]] = []
        for score, idx in zip(scores[0], indices[0]):
            if int(idx) < 0:
                continue
            score_val = float(score)
            if score_val < threshold:
                continue
            doc = self.documents[int(idx)]
            results.append({**doc, "score": round(score_val, 4)})
        return results

    def retrieve(
        self,
        query: str,
        top_k: int = 4,
        min_score: float | None = None,
        backend_override: Literal["faiss", "tfidf"] | None = None,
    ) -> list[dict[str, Any]]:
        if not self.is_loaded:
            return []

        active_backend = backend_override or self.backend
        if active_backend == "faiss" and self._faiss_index is not None:
            try:
                return self._retrieve_faiss(query, top_k=top_k, min_score=min_score)
            except Exception as exc:
                logger.warning("FAISS query failed (%s); falling back to TF-IDF.", exc)
                fallback_min = min_score if backend_override == "tfidf" else None
                return self._retrieve_tfidf(query, top_k=top_k, min_score=fallback_min)

        return self._retrieve_tfidf(query, top_k=top_k, min_score=min_score)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build or query Sagumi FAISS RAG index")
    parser.add_argument("--rebuild", action="store_true", help="Force rebuild FAISS index")
    parser.add_argument("--query", type=str, default=None, help="Sample query to retrieve")
    parser.add_argument("--top-k", type=int, default=4)
    parser.add_argument(
        "--compare",
        action="store_true",
        help="Show FAISS vs TF-IDF retrieval side-by-side",
    )
    args = parser.parse_args()

    retriever = KnowledgeRetriever()
    retriever.load(force_rebuild=args.rebuild)
    print(
        f"Loaded KB ({len(retriever.documents)} docs) | backend={retriever.backend} | "
        f"model={retriever.embedding_model} ({retriever.embedding_dim}d)"
    )

    if args.query:
        if args.compare:
            print(f"\nQuery: {args.query}")
            for mode in ("faiss", "tfidf"):
                if mode == "faiss" and retriever.backend != "faiss":
                    print("  [faiss] unavailable (no API key or index)")
                    continue
                hits = retriever.retrieve(args.query, top_k=args.top_k, backend_override=mode)
                formatted = ", ".join(f"{h['id']} ({h['score']:.4f})" for h in hits) or "(none)"
                print(f"  [{mode:<5}] {formatted}")
        else:
            hits = retriever.retrieve(args.query, top_k=args.top_k)
            print(f"\nQuery: {args.query} (backend={retriever.backend})")
            for h in hits:
                print(f"  - {h['id']} ({h['score']:.4f}): {h['content']}")


if __name__ == "__main__":
    main()
