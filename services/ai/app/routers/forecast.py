import math

from fastapi import APIRouter, Query

from app.schemas import ForecastItem, StockForecastResponse

router = APIRouter(tags=["Forecast"])

# Baseline starter data aligned with real UMKM catalog products (placeholder avg daily sales)
# Replaced by real DS-06 / DS-07 forecast model in Sprint 3.
_BASELINE_PRODUCTS = [
    ("19ffbcc1-bf2f-4407-b11f-a07126aa0ed4", "Biskuit Sagu Cokelat", 6.5),
    ("7d398a14-2ca5-4560-9ab0-c07e5548e2a1", "Crispy Brownies Sagu", 4.8),
    ("adbf5138-3b0f-4240-85e3-2b087fc87cfe", "Chips Sagu Daun Kelor", 3.5),
    ("76409f60-788d-4d6a-bc86-e6279d9eb937", "Biskuit Sagu Mete", 4.2),
    ("1ac7a9f9-dba3-4b84-8f12-7c024c1d1d3b", "Teng-Teng Cokelat Mete", 2.8),
]


@router.get("/forecast/stock", response_model=StockForecastResponse)
def forecast_stock(days: int = Query(default=7, ge=1, le=30)) -> StockForecastResponse:
    items = []
    for product_id, product_name, avg_daily in _BASELINE_PRODUCTS:
        predicted = math.ceil(avg_daily * days)
        recommended = math.ceil(predicted * 1.15)  # 15% safety buffer
        items.append(
            ForecastItem(
                product_id=product_id,
                product_name=product_name,
                avg_daily_sales=avg_daily,
                predicted_demand=predicted,
                recommended_stock=recommended,
            )
        )

    return StockForecastResponse(
        horizon_days=days,
        model_used="moving_average_baseline",
        items=items,
    )

