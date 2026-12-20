from __future__ import annotations

from datetime import date

from fastapi import APIRouter, HTTPException, Query

from app.schemas import ForecastEventMode, StockForecastResponse
from app.services.forecast_service import forecast_service

router = APIRouter(tags=["Forecast"])


@router.get("/forecast/stock", response_model=StockForecastResponse)
def forecast_stock(
    days: int = Query(default=7, ge=1, le=30),
    event_mode: ForecastEventMode = Query(default="normal"),
    start_date: str | None = Query(default=None, description="Optional YYYY-MM-DD start date"),
) -> StockForecastResponse:
    parsed_start: date | None = None
    if start_date is not None:
        try:
            parsed_start = date.fromisoformat(start_date)
        except ValueError as err:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "VALIDATION_ERROR",
                    "message": "start_date harus berformat YYYY-MM-DD yang valid",
                },
            ) from err

    return forecast_service.predict(
        days=days,
        event_mode=event_mode,
        start_date=parsed_start,
    )
