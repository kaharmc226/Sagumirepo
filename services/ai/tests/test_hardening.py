"""Tests for FastAPI internal API key protection and quota error handling (AI-10)."""

from __future__ import annotations

import json
import os
import socket
import threading
import time
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn
from fastapi import HTTPException

from app.config import _resolve_ai_env, settings
from app.main import app
from app.services.chat_service import ChatService


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _http_json(
    url: str,
    method: str = "GET",
    payload: dict | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req_headers = dict(headers or {})
    if payload is not None:
        req_headers["Content-Type"] = "application/json"
    req = Request(url, data=data, headers=req_headers, method=method)
    try:
        with urlopen(req, timeout=10.0) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


class FastApiHardeningTests(unittest.TestCase):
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
                status, body = _http_json(f"{cls.base_url}/health")
                if status == 200 and body.get("status") == "ok":
                    return
            except Exception:
                time.sleep(0.2)
        raise RuntimeError("FastAPI test server failed to start within 15s")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.should_exit = True
        cls.thread.join(timeout=5.0)

    def test_internal_api_key_protects_endpoints_while_health_stays_public(self) -> None:
        mocked_settings = SimpleNamespace(
            **{
                **settings.__dict__,
                "ai_internal_api_key": "sagumi-secret-internal-key",
            }
        )

        with patch("app.security.app_config.settings", mocked_settings):
            # Health remains public without key
            health_status, health_body = _http_json(f"{self.base_url}/health")
            self.assertEqual(health_status, 200)
            self.assertEqual(health_body["status"], "ok")

            # Missing key -> 401 on protected routes
            s1, b1 = _http_json(
                f"{self.base_url}/classify-intent",
                method="POST",
                payload={"text": "Harga Biskuit Sagu Cokelat?"},
            )
            self.assertEqual(s1, 401)
            self.assertEqual(b1["detail"]["code"], "UNAUTHORIZED")

            s2, _ = _http_json(
                f"{self.base_url}/chat",
                method="POST",
                payload={"message": "Halo"},
                headers={"X-Internal-API-Key": "wrong-key"},
            )
            self.assertEqual(s2, 401)

            s3, _ = _http_json(f"{self.base_url}/forecast/stock?days=7")
            self.assertEqual(s3, 401)

            # Matching key -> 200 on protected routes
            ok_intent_status, ok_intent = _http_json(
                f"{self.base_url}/classify-intent",
                method="POST",
                payload={"text": "Harga Biskuit Sagu Cokelat berapa?"},
                headers={"X-Internal-API-Key": "sagumi-secret-internal-key"},
            )
            self.assertEqual(ok_intent_status, 200)
            self.assertEqual(ok_intent["intent"], "tanya_produk")

            ok_forecast_status, ok_forecast = _http_json(
                f"{self.base_url}/forecast/stock?days=7",
                headers={"X-Internal-API-Key": "sagumi-secret-internal-key"},
            )
            self.assertEqual(ok_forecast_status, 200)
            self.assertEqual(ok_forecast["horizon_days"], 7)

    def test_gemini_quota_exhaustion_returns_503_ai_service_unavailable(self) -> None:
        service = ChatService()
        service.load()

        fake_client = MagicMock()
        fake_client.models.generate_content.side_effect = RuntimeError(
            "429 RESOURCE_EXHAUSTED: Quota exceeded for free tier"
        )

        with (
            patch.object(service, "_get_client", return_value=fake_client),
            patch("app.services.chat_service.settings") as mock_settings,
        ):
            mock_settings.has_gemini_key = True
            mock_settings.gemini_api_key = "fake-key"
            mock_settings.gemini_model = "gemini-3.8-flash"
            mock_settings.gemini_timeout_seconds = 10.0

            with self.assertRaises(HTTPException) as ctx:
                service.generate_reply("Harga Biskuit Sagu Cokelat?")

        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.detail["code"], "AI_SERVICE_UNAVAILABLE")

    def test_missing_internal_key_fails_closed_in_production_and_stays_open_in_dev(self) -> None:
        prod_settings = SimpleNamespace(
            **{
                **settings.__dict__,
                "ai_env": "production",
                "ai_internal_api_key": "",
            }
        )
        with patch("app.security.app_config.settings", prod_settings):
            health_status, health_body = _http_json(f"{self.base_url}/health")
            self.assertEqual(health_status, 200)
            self.assertEqual(health_body["status"], "ok")

            for method, path, payload in (
                ("POST", "/classify-intent", {"text": "Harga Biskuit Sagu Cokelat?"}),
                ("POST", "/chat", {"message": "Halo"}),
                ("GET", "/forecast/stock?days=7", None),
            ):
                status, body = _http_json(
                    f"{self.base_url}{path}",
                    method=method,
                    payload=payload,
                )
                self.assertEqual(status, 503)
                self.assertEqual(body["detail"]["code"], "INTERNAL_AUTH_MISCONFIGURED")

        dev_settings = SimpleNamespace(
            **{
                **settings.__dict__,
                "ai_env": "development",
                "ai_internal_api_key": "",
            }
        )
        with patch("app.security.app_config.settings", dev_settings):
            s_intent, b_intent = _http_json(
                f"{self.base_url}/classify-intent",
                method="POST",
                payload={"text": "Harga Biskuit Sagu Cokelat berapa?"},
            )
            self.assertEqual(s_intent, 200)
            self.assertEqual(b_intent["intent"], "tanya_produk")

            s_forecast, b_forecast = _http_json(f"{self.base_url}/forecast/stock?days=7")
            self.assertEqual(s_forecast, 200)
            self.assertEqual(b_forecast["horizon_days"], 7)

    def test_resolve_ai_env_detects_hosted_runtimes(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(_resolve_ai_env(), "development")

        with patch.dict(os.environ, {"RENDER": "true"}, clear=True):
            self.assertEqual(_resolve_ai_env(), "production")

        with patch.dict(os.environ, {"K_SERVICE": "sagumi-ai"}, clear=True):
            self.assertEqual(_resolve_ai_env(), "production")

        with patch.dict(os.environ, {"AI_ENV": "staging", "RENDER": "true"}, clear=True):
            self.assertEqual(_resolve_ai_env(), "staging")


if __name__ == "__main__":
    unittest.main()

