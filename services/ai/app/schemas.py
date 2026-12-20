"""Pydantic schemas aligned with docs/API_CONTRACT.md Section 4."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

IntentLabel = Literal["tanya_produk", "pemesanan", "keluhan", "lain_lain"]
ForecastEventMode = Literal[
    "normal",
    "pameran_bi",
    "awal_ramadan",
    "menjelang_lebaran",
    "menjelang_idul_adha",
    # Legacy v1 aliases kept backward-compatible
    "ramadan",
    "pra_idul_fitri",
    "idul_fitri",
    "idul_adha",
    "acara_bi",
]


class ModelsHealth(BaseModel):
    intent_classifier: Literal["loaded", "not_loaded"]
    rag_index: Literal["loaded", "not_loaded"]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    models: ModelsHealth


def _strip_non_empty(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Field must not be blank or whitespace only")
    return cleaned


class ClassifyIntentRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        return _strip_non_empty(value)


class ClassifyIntentResponse(BaseModel):
    intent: IntentLabel
    confidence: float = Field(..., ge=0.0, le=1.0)


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        return _strip_non_empty(value)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    intent: IntentLabel | None = None
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=10)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        return _strip_non_empty(value)


class ChatResponse(BaseModel):
    answer: str
    sources: list[str] = Field(default_factory=list)


class ForecastItem(BaseModel):
    product_id: str
    product_name: str
    avg_daily_sales: float
    predicted_demand: int
    recommended_stock: int
    baseline_predicted_demand: int | None = None


class StockForecastResponse(BaseModel):
    horizon_days: int
    model_used: str
    start_date: str | None = None
    event_mode: str = "normal"
    scenario_label: str | None = None
    baseline_model: str = "normal_scenario_same_model"
    evaluation: dict[str, Any] | None = None
    items: list[ForecastItem]

