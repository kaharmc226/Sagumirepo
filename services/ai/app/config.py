"""Configuration loader for Sagumi AI Service (reads root .env first)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

SERVICE_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = SERVICE_ROOT.parent.parent

# Load monorepo root .env first, then optional services/ai/.env override
load_dotenv(REPO_ROOT / ".env")
load_dotenv(SERVICE_ROOT / ".env", override=True)

_PLACEHOLDER_KEYS = {"", "your-gemini-api-key", "change-me"}
_DEV_ENVIRONMENTS = {"development", "dev", "local", "test"}


def _resolve_ai_env() -> str:
    """Resolve runtime environment; Render and Cloud Run default to production."""
    explicit = os.getenv("AI_ENV", "").strip().lower()
    if explicit:
        return explicit
    if os.getenv("RENDER") or os.getenv("K_SERVICE"):
        return "production"
    return "development"


@dataclass(frozen=True)
class Settings:
    ai_port: int = int(os.getenv("AI_PORT", "8000"))
    ai_env: str = field(default_factory=_resolve_ai_env)
    ai_internal_api_key: str = os.getenv("AI_INTERNAL_API_KEY", "").strip()
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()
    gemini_embedding_model: str = os.getenv(
        "GEMINI_EMBEDDING_MODEL", "gemini-embedding-001"
    ).strip()
    embedding_dim: int = int(os.getenv("EMBEDDING_DIM", "768"))
    gemini_timeout_seconds: float = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "20"))
    intent_confidence_threshold: float = float(
        os.getenv("INTENT_CONFIDENCE_THRESHOLD", "0.6")
    )
    model_path: Path = SERVICE_ROOT / "models" / "intent_v1.joblib"
    dataset_path: Path = SERVICE_ROOT / "data" / "processed" / "intent_synthetic_v1.csv"
    prompt_path: Path = SERVICE_ROOT / "prompts" / "system_prompt.txt"
    kb_path: Path = SERVICE_ROOT / "rag" / "faqs_seed.json"
    rag_index_path: Path = SERVICE_ROOT / "models" / "rag_index.faiss"
    rag_meta_path: Path = SERVICE_ROOT / "models" / "rag_index_meta.json"
    forecast_model_path: Path = SERVICE_ROOT / "models" / "stock_forecast_lgbm.json"

    @property
    def has_gemini_key(self) -> bool:
        return self.gemini_api_key.lower() not in _PLACEHOLDER_KEYS

    @property
    def is_production(self) -> bool:
        return self.ai_env.strip().lower() not in _DEV_ENVIRONMENTS


settings = Settings()

