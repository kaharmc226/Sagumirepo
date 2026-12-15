"""Pure-Python LightGBM stock forecast service (0 extra runtime dependencies)."""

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

_EVENT_FLAG_INDEX: dict[str, int] = {
    "ramadan": 0,
    "pra_idul_fitri": 1,
    "idul_fitri": 2,
    "idul_adha": 3,
    "acara_bi": 4,
}


def _eval_compact_tree(tree: dict[str, Any], features: list[float]) -> float:
    node = tree
    while "v" not in node:
        if features[node["f"]] <= node["t"]:
            node = node["l"]
        else:
            node = node["r"]
    return float(node["v"])


class ForecastService:
    """Loads exported LightGBM JSON trees and serves multi-horizon stock forecasts."""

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

    def _build_feature_row(
        self,
        product_index: int,
        num_products: int,
        target_date: date,
        event_mode: ForecastEventMode,
    ) -> list[float]:
        dow = target_date.weekday()
        is_weekend = 1.0 if dow >= 5 else 0.0
        month = float(target_date.month)

        row = [0.0] * (num_products + 7 + 2 + 5)
        row[product_index] = 1.0
        row[num_products + dow] = 1.0

        offset = num_products + 7
        row[offset] = is_weekend
        row[offset + 1] = month

        flag_idx = _EVENT_FLAG_INDEX.get(event_mode)
        if flag_idx is not None:
            row[offset + 2 + flag_idx] = 1.0
        return row

    def predict(
        self,
        days: int = 7,
        event_mode: ForecastEventMode = "normal",
        start_date: date | None = None,
    ) -> StockForecastResponse:
        origin = start_date or datetime.now(_WITA_TZ).date()
        artifact = self._ensure_loaded()

        if artifact is None:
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
                event_mode=event_mode,
                baseline_model="moving_average_baseline",
                items=items,
            )

        products: list[dict[str, Any]] = artifact["products"]
        trees: list[dict[str, Any]] = artifact["trees"]
        safety_ratio = float(artifact.get("safety_buffer_ratio", 0.15))
        num_products = len(products)
        horizon_dates = [origin + timedelta(days=offset) for offset in range(days)]

        items = []
        for idx, prod in enumerate(products):
            daily_preds: list[float] = []
            daily_baseline: list[float] = []
            sn_map: dict[str, float] = prod.get("seasonal_naive_by_dow", {})

            for d in horizon_dates:
                row = self._build_feature_row(idx, num_products, d, event_mode)
                raw_pred = sum(_eval_compact_tree(tree, row) for tree in trees)
                daily_preds.append(max(0.0, raw_pred))
                daily_baseline.append(max(0.0, float(sn_map.get(str(d.weekday()), 0.0))))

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
            model_used=str(artifact.get("model_name", "lightgbm_calendar_l2")),
            start_date=origin.isoformat(),
            event_mode=event_mode,
            baseline_model=str(artifact.get("baseline_model", "seasonal_naive_m7")),
            evaluation=test_metrics,
            items=items,
        )


forecast_service = ForecastService()

