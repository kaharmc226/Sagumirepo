"""FastAPI entry point for Sagumi Internal AI Service (OPS-09)."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI

from app.config import settings
from app.routers import chat, forecast, health, intent
from app.security import verify_internal_api_key
from app.services.chat_service import chat_service
from app.services.forecast_service import forecast_service
from app.services.intent_service import intent_service

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.is_production and not settings.ai_internal_api_key:
        logger.warning(
            "AI_INTERNAL_API_KEY is empty while AI_ENV=%s; protected endpoints will fail closed with 503 INTERNAL_AUTH_MISCONFIGURED.",
            settings.ai_env,
        )
    intent_service.load_or_train()
    chat_service.load()
    forecast_service.load()
    yield


app = FastAPI(
    title="Sagumi AI Service",
    description="Internal AI microservice for intent classification, RAG + Gemini chat, and stock forecasting (A26-CS277).",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(health.router)
app.include_router(intent.router, dependencies=[Depends(verify_internal_api_key)])
app.include_router(chat.router, dependencies=[Depends(verify_internal_api_key)])
app.include_router(forecast.router, dependencies=[Depends(verify_internal_api_key)])

