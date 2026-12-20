"""Tests for pure-Python Poisson GLM v2 stock forecast service and /forecast/stock endpoint."""

from __future__ import annotations

import json
import socket
import threading
import time
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn

from app.config import settings
from app.main import app
from app.services.forecast_service import ForecastService

EXPECTED_PRODUCT_IDS = {
    "19ffbcc1-bf2f-4407-b11f-a07126aa0ed4",
    "7d398a14-2ca5-4560-9ab0-c07e5548e2a1",
    "adbf5138-3b0f-4240-85e3-2b087fc87cfe",
    "76409f60-788d-4d6a-bc86-e6279d9eb937",
    "1ac7a9f9-dba3-4b84-8f12-7c024c1d1d3b",
}


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _http_json(url: str, headers: dict[str, str] | None = None) -> tuple[int, dict]:
    req = Request(url, headers=dict(headers or {}), method="GET")
    try:
        with urlopen(req, timeout=10.0) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


class ForecastServiceTests(unittest.TestCase):
    def test_loaded_model_predicts_all_five_catalog_products(self) -> None:
        svc = ForecastService(settings.forecast_model_path)
        svc.load()
        self.assertTrue(svc.is_loaded)

        res = svc.predict(days=7, event_mode="normal")
        self.assertEqual(res.horizon_days, 7)
        self.assertEqual(res.model_used, "poisson_glm_event_phase_v2")
        self.assertEqual(res.baseline_model, "normal_scenario_same_model")
        self.assertEqual(res.event_mode, "normal")
        self.assertEqual(res.scenario_label, "Hari Biasa")
        self.assertEqual(len(res.items), 5)
        self.assertEqual({item.product_id for item in res.items}, EXPECTED_PRODUCT_IDS)
        for item in res.items:
            self.assertGreater(item.predicted_demand, 0)
            self.assertEqual(item.predicted_demand, item.baseline_predicted_demand)
            self.assertGreaterEqual(item.recommended_stock, item.predicted_demand)

    def test_event_lifts_and_realistic_windows(self) -> None:
        svc = ForecastService(settings.forecast_model_path)
        svc.load()
        origin = date(2027, 6, 1)

        normal_7 = svc.predict(days=7, event_mode="normal", start_date=origin)
        lebaran_7 = svc.predict(days=7, event_mode="menjelang_lebaran", start_date=origin)
        adha_7 = svc.predict(days=7, event_mode="menjelang_idul_adha", start_date=origin)
        bi_7 = svc.predict(days=7, event_mode="pameran_bi", start_date=origin)

        normal_30 = svc.predict(days=30, event_mode="normal", start_date=origin)
        adha_30 = svc.predict(days=30, event_mode="menjelang_idul_adha", start_date=origin)
        bi_30 = svc.predict(days=30, event_mode="pameran_bi", start_date=origin)

        total = lambda resp: sum(i.predicted_demand for i in resp.items)
        self.assertGreater(total(lebaran_7), total(normal_7))
        self.assertGreater(total(adha_7), total(normal_7))

        # 30-day event ratios must be strictly smaller than 7-day ratios (event does not stay on 30 days)
        adha_ratio_7 = total(adha_7) / total(normal_7)
        adha_ratio_30 = total(adha_30) / total(normal_30)
        self.assertLess(adha_ratio_30, adha_ratio_7)

        bi_ratio_7 = total(bi_7) / total(normal_7)
        bi_ratio_30 = total(bi_30) / total(normal_30)
        self.assertLess(bi_ratio_30, bi_ratio_7)

        # Cross-month stability: no June 4.0x anomaly
        for m in (1, 6, 12):
            d = date(2027, m, 1)
            n = total(svc.predict(days=7, event_mode="normal", start_date=d))
            b = total(svc.predict(days=7, event_mode="pameran_bi", start_date=d))
            ratio = b / n
            self.assertGreaterEqual(ratio, 2.0)
            self.assertLessEqual(ratio, 2.5)

    def test_legacy_event_aliases_map_to_canonical_scenarios(self) -> None:
        svc = ForecastService(settings.forecast_model_path)
        svc.load()
        origin = date(2027, 3, 1)

        for legacy, canonical in [
            ("pra_idul_fitri", "menjelang_lebaran"),
            ("acara_bi", "pameran_bi"),
            ("idul_adha", "menjelang_idul_adha"),
        ]:
            res_leg = svc.predict(days=14, event_mode=legacy, start_date=origin)  # type: ignore[arg-type]
            res_can = svc.predict(days=14, event_mode=canonical, start_date=origin)  # type: ignore[arg-type]
            self.assertEqual(res_leg.event_mode, canonical)
            self.assertEqual(
                [i.predicted_demand for i in res_leg.items],
                [i.predicted_demand for i in res_can.items],
            )

    def test_missing_artifact_falls_back_gracefully(self) -> None:
        svc = ForecastService(Path("nonexistent_forecast_model.json"))
        svc.load()
        self.assertFalse(svc.is_loaded)

        res = svc.predict(days=14)
        self.assertEqual(res.model_used, "moving_average_baseline")
        self.assertEqual(res.baseline_model, "moving_average_baseline")
        self.assertEqual(res.horizon_days, 14)
        self.assertEqual(len(res.items), 5)


class ForecastEndpointTests(unittest.TestCase):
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

    def test_forecast_endpoint_variants_and_validation(self) -> None:
        mocked_settings = SimpleNamespace(
            **{
                **settings.__dict__,
                "ai_internal_api_key": "forecast-test-key",
            }
        )
        headers = {"X-Internal-API-Key": "forecast-test-key"}

        with patch("app.security.app_config.settings", mocked_settings):
            # Missing key -> 401
            s_unauth, _ = _http_json(f"{self.base_url}/forecast/stock?days=7")
            self.assertEqual(s_unauth, 401)

            # Canonical event_mode with start_date
            s_ok, body_ok = _http_json(
                f"{self.base_url}/forecast/stock?days=14&event_mode=pameran_bi&start_date=2026-12-15",
                headers=headers,
            )
            self.assertEqual(s_ok, 200)
            self.assertEqual(body_ok["horizon_days"], 14)
            self.assertEqual(body_ok["event_mode"], "pameran_bi")
            self.assertEqual(body_ok["start_date"], "2026-12-15")
            self.assertEqual(body_ok["model_used"], "poisson_glm_event_phase_v2")
            self.assertEqual(body_ok["baseline_model"], "normal_scenario_same_model")
            self.assertEqual(len(body_ok["items"]), 5)

            # Legacy alias event_mode -> resolved to canonical
            s_leg, body_leg = _http_json(
                f"{self.base_url}/forecast/stock?days=14&event_mode=acara_bi&start_date=2026-12-15",
                headers=headers,
            )
            self.assertEqual(s_leg, 200)
            self.assertEqual(body_leg["event_mode"], "pameran_bi")

            # Invalid days -> 422
            s_bad_days, _ = _http_json(f"{self.base_url}/forecast/stock?days=31", headers=headers)
            self.assertEqual(s_bad_days, 422)

            # Invalid event_mode -> 422
            s_bad_event, _ = _http_json(
                f"{self.base_url}/forecast/stock?days=7&event_mode=unknown",
                headers=headers,
            )
            self.assertEqual(s_bad_event, 422)

            # Invalid start_date -> 422
            s_bad_date, _ = _http_json(
                f"{self.base_url}/forecast/stock?days=7&start_date=2026-99-99",
                headers=headers,
            )
            self.assertEqual(s_bad_date, 422)


if __name__ == "__main__":
    unittest.main()
