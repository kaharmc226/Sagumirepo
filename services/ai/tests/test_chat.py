"""Unit and integration tests for FastAPI /chat Gemini integration (AI-04)."""

from __future__ import annotations

import json
import socket
import threading
import time
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn
from fastapi import HTTPException

from app.config import settings
from app.main import app
from app.schemas import ChatHistoryItem
from app.services.chat_service import ChatService, chat_service


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _http_json(
    url: str,
    method: str = "GET",
    payload: dict | None = None,
    timeout: float = 30.0,
) -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


class ChatServiceUnitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.service = ChatService()
        cls.service.load()

    def test_history_normalization_truncates_to_6_and_alternates(self) -> None:
        history = [
            ChatHistoryItem(role="user", content="Pesan terlalu lama 1"),
            ChatHistoryItem(role="assistant", content="Balasan terlalu lama 2"),
            # Last 6 start with assistant -> leading assistant must be dropped
            ChatHistoryItem(role="assistant", content="Halo kak!"),
            ChatHistoryItem(role="user", content="Ada keripik?"),
            ChatHistoryItem(role="user", content="Yang pedas ya"),
            ChatHistoryItem(role="assistant", content="Ada varian pedas kak."),
            ChatHistoryItem(role="assistant", content="Harganya Rp16.000."),
            ChatHistoryItem(role="user", content="Bisa kirim luar kota?"),
        ]

        turns = self.service._normalize_history_turns("PROMPT_AKHIR", history=history)

        self.assertEqual(turns[0][0], "user")
        for idx in range(1, len(turns)):
            self.assertNotEqual(turns[idx - 1][0], turns[idx][0])
        self.assertEqual(turns[-1][0], "user")
        self.assertIn("Bisa kirim luar kota?", turns[-1][1])
        self.assertIn("PROMPT_AKHIR", turns[-1][1])
        self.assertNotIn("Pesan terlalu lama 1", " ".join(text for _, text in turns))

    def test_followup_retrieval_uses_history_context(self) -> None:
        history = [ChatHistoryItem(role="user", content="Ada biskuit sagu?")]
        docs = self.service._retrieve_docs("Yang cokelat harganya berapa?", history=history)
        doc_ids = [d["id"] for d in docs]
        self.assertIn("product:biskuit-sagu-cokelat", doc_ids)

    def test_fallback_when_api_key_not_configured(self) -> None:
        with patch("app.services.chat_service.settings") as mock_settings:
            mock_settings.has_gemini_key = False
            mock_settings.gemini_api_key = ""
            answer, sources = self.service.generate_reply(
                message="Biskuit Sagu Cokelat harganya berapa?",
                intent="tanya_produk",
            )

        self.assertIn("Mode fallback lokal", answer)
        self.assertTrue(len(sources) > 0)

    def test_gemini_timeout_or_error_returns_503(self) -> None:
        fake_client = MagicMock()
        fake_client.models.generate_content.side_effect = TimeoutError("Simulated timeout")

        with (
            patch.object(self.service, "_get_client", return_value=fake_client),
            patch("app.services.chat_service.settings") as mock_settings,
        ):
            mock_settings.has_gemini_key = True
            mock_settings.gemini_api_key = "fake-valid-looking-key"
            mock_settings.gemini_model = "gemini-3.8-flash"
            mock_settings.gemini_timeout_seconds = 5.0

            with self.assertRaises(HTTPException) as ctx:
                self.service.generate_reply("Biskuit Sagu Mete harganya berapa?")

        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.detail["code"], "AI_SERVICE_UNAVAILABLE")


@unittest.skipUnless(settings.has_gemini_key, "Requires GEMINI_API_KEY in .env")
class ChatLiveIntegrationTests(unittest.TestCase):
    server: uvicorn.Server
    thread: threading.Thread
    base_url: str

    @classmethod
    def setUpClass(cls) -> None:
        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()

        deadline = time.time() + 15.0
        while time.time() < deadline:
            try:
                status, body = _http_json(f"{cls.base_url}/health", timeout=2.0)
                if status == 200 and body.get("status") == "ok":
                    return
            except Exception:
                time.sleep(0.2)
        raise RuntimeError("FastAPI test server failed to become healthy within 15s")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.should_exit = True
        cls.thread.join(timeout=5.0)

    def test_live_fastapi_health_openapi_and_chat(self) -> None:
        health_status, health_body = _http_json(f"{self.base_url}/health")
        self.assertEqual(health_status, 200)
        self.assertEqual(health_body["status"], "ok")
        self.assertEqual(health_body["models"]["intent_classifier"], "loaded")
        self.assertEqual(health_body["models"]["rag_index"], "loaded")

        openapi_status, openapi_body = _http_json(f"{self.base_url}/openapi.json")
        self.assertEqual(openapi_status, 200)
        chat_responses = openapi_body["paths"]["/chat"]["post"]["responses"]
        self.assertIn("503", chat_responses)

        blank_status, _ = _http_json(
            f"{self.base_url}/chat",
            method="POST",
            payload={"message": "   "},
        )
        self.assertEqual(blank_status, 422)

        chat_status, chat_body = _http_json(
            f"{self.base_url}/chat",
            method="POST",
            payload={
                "message": "Yang cokelat harganya berapa?",
                "intent": "tanya_produk",
                "history": [
                    {"role": "user", "content": "Ada biskuit sagu?"},
                    {
                        "role": "assistant",
                        "content": "Ada kak, tersedia Biskuit Sagu Cokelat dan Biskuit Sagu Mete.",
                    },
                ],
            },
            timeout=30.0,
        )
        self.assertEqual(chat_status, 200)
        self.assertNotIn("Mode fallback lokal", chat_body["answer"])
        self.assertIn("17.000", chat_body["answer"])
        self.assertTrue(len(chat_body["sources"]) > 0)
        print(f"\n[LIVE GEMINI SAMPLE] answer={chat_body['answer']!r} sources={chat_body['sources']}")

    def test_invalid_gemini_api_key_returns_503(self) -> None:
        with self.assertRaises(HTTPException) as ctx:
            chat_service.generate_reply(
                message="Halo",
                api_key_override="AIzaInvalidKeyForTesting12345",
            )

        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.detail["code"], "AI_SERVICE_UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()

