"""Pure-Python Poisson GLM stock forecast service (0 extra runtime dependencies)."""

from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app.config import settings
from app.schemas import ForecastEventMode, ForecastItem, StockForecastResponse

# WITA (UTC+8) matches UMKM Sagumi's local operational timezone in Kendari
_WITA_TZ = timezone(timedelta(hours=8))

_FALLBACK_PRODUCTS: list[dict[str, Any]] = [
    {
        "product_id": "19ffbcc1-bf2f-4407-b11f-a07126aa0ed4",
        "product_name": "Biskuit Sagu Cokelat",
        "avg_daily_sales": 6.5,
    },
    {
        "product_id": "7d398a14-2ca5-4560-9ab0-c07e5548e2a1",
        "product_name": "Crispy Brownies Sagu",
        "avg_daily_sales": 4.8,
    },
    {
        "product_id": "adbf5138-3b0f-4240-85e3-2b087fc87cfe",
        "product_name": "Chips Sagu Daun Kelor",
        "avg_daily_sales": 3.5,
    },
    {
        "product_id": "76409f60-788d-4d6a-bc86-e6279d9eb937",
        "product_name": "Biskuit Sagu Mete",
        "avg_daily_sales": 4.2,
    },
    {
        "product_id": "1ac7a9f9-dba3-4b84-8f12-7c024c1d1d3b",
        "product_name": "Teng-Teng Cokelat Mete",
        "avg_daily_sales": 2.8,
    },
]

_DEFAULT_LEGACY_ALIASES: dict[str, str] = {
    "ramadan": "awal_ramadan",
    "pra_idul_fitri": "menjelang_lebaran",
    "idul_fitri": "menjelang_lebaran",
    "idul_adha": "menjelang_idul_adha",
    "acara_bi": "pameran_bi",
}


class ForecastService:
    """Loads exported Poisson GLM coefficient tables and serves multi-horizon stock forecasts."""

    def __init__(self, model_path: Path | None = None) -> None:
        self.model_path = model_path or settings.forecast_model_path
        self._artifact: dict[str, Any] | None = None

    @property
    def is_loaded(self) -> bool:
        return self._artifact is not None

    def load(self) -> None:
        if not self.model_path.exists():
            self._artifact = None
            return
        try:
            self._artifact = json.loads(self.model_path.read_text(encoding="utf-8"))
        except Exception:
            self._artifact = None

    def _ensure_loaded(self) -> dict[str, Any] | None:
        if self._artifact is None:
            self.load()
        return self._artifact

    def predict(
        self,
        days: int = 7,
        event_mode: ForecastEventMode = "normal",
        start_date: date | None = None,
    ) -> StockForecastResponse:
        origin = start_date or datetime.now(_WITA_TZ).date()
        artifact = self._ensure_loaded()

        if artifact is None:
            resolved_mode = _DEFAULT_LEGACY_ALIASES.get(event_mode, event_mode)
            items: list[ForecastItem] = []
            for p in _FALLBACK_PRODUCTS:
                predicted = math.ceil(p["avg_daily_sales"] * days)
                items.append(
                    ForecastItem(
                        product_id=p["product_id"],
                        product_name=p["product_name"],
                        avg_daily_sales=p["avg_daily_sales"],
                        predicted_demand=predicted,
                        recommended_stock=math.ceil(predicted * 1.15),
                        baseline_predicted_demand=predicted,
                    )
                )
            return StockForecastResponse(
                horizon_days=days,
                model_used="moving_average_baseline",
                start_date=origin.isoformat(),
                event_mode=resolved_mode,
                baseline_model="moving_average_baseline",
                items=items,
            )

        aliases: dict[str, str] = {
            **_DEFAULT_LEGACY_ALIASES,
            **artifact.get("legacy_event_aliases", {}),
        }
        resolved_mode = aliases.get(event_mode, event_mode)

        products: list[dict[str, Any]] = artifact["products"]
        scenarios: dict[str, dict[str, Any]] = artifact["scenarios"]
        log_lift: dict[str, list[float]] = artifact["log_lift"]
        safety_ratio = float(artifact.get("safety_buffer_ratio", 0.15))

        scenario_cfg = scenarios.get(resolved_mode, scenarios["normal"])
        windows: list[list[Any]] = scenario_cfg.get("windows", [])
        scenario_label = scenario_cfg.get("label")

        items = []
        for idx, prod in enumerate(products):
            base_log: list[float] = prod["base_log"]
            daily_preds: list[float] = []
            daily_baseline: list[float] = []

            for day_idx in range(days):
                d = origin + timedelta(days=day_idx)
                dow = d.weekday()
                active_phase = next(
                    (ph for ph, start_off, end_off in windows if start_off <= day_idx < end_off),
                    None,
                )
                base_z = float(base_log[dow])
                lift_z = float(log_lift[active_phase][idx]) if active_phase and active_phase in log_lift else 0.0
                daily_preds.append(max(0.0, math.exp(base_z + lift_z)))
                daily_baseline.append(max(0.0, math.exp(base_z)))

            total_pred_float = sum(daily_preds)
            total_baseline_float = sum(daily_baseline)
            predicted_demand = int(math.ceil(total_pred_float))
            baseline_demand = int(math.ceil(total_baseline_float))
            avg_daily = round(total_pred_float / days, 2)
            recommended_stock = int(math.ceil(predicted_demand * (1.0 + safety_ratio)))

            items.append(
                ForecastItem(
                    product_id=prod["product_id"],
                    product_name=prod["product_name"],
                    avg_daily_sales=avg_daily,
                    predicted_demand=predicted_demand,
                    recommended_stock=recommended_stock,
                    baseline_predicted_demand=baseline_demand,
                )
            )

        test_metrics = artifact.get("metrics", {}).get("daily_holdout_test_oct_dec_2026")
        return StockForecastResponse(
            horizon_days=days,
            model_used=str(artifact.get("model_name", "poisson_glm_event_phase_v2")),
            start_date=origin.isoformat(),
            event_mode=resolved_mode,
            scenario_label=scenario_label,
            baseline_model=str(artifact.get("baseline_model", "normal_scenario_same_model")),
            evaluation=test_metrics,
            items=items,
        )


forecast_service = ForecastService()
