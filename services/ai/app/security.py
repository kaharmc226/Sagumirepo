"""Internal service authentication dependency for FastAPI endpoints (AI-10)."""

from __future__ import annotations

import hmac

from fastapi import Header, HTTPException

import app.config as app_config

_DEV_ENVIRONMENTS = {"development", "dev", "local", "test"}


def verify_internal_api_key(
    x_internal_api_key: str | None = Header(default=None, alias="X-Internal-API-Key"),
) -> None:
    """Require X-Internal-API-Key; fail closed outside local development if key is missing."""
    expected = app_config.settings.ai_internal_api_key.strip()
    if not expected:
        ai_env = str(getattr(app_config.settings, "ai_env", "development") or "development").strip().lower()
        if ai_env in _DEV_ENVIRONMENTS:
            return
        raise HTTPException(
            status_code=503,
            detail={
                "code": "INTERNAL_AUTH_MISCONFIGURED",
                "message": "Internal API key is not configured",
            },
        )

    provided = (x_internal_api_key or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=401,
            detail={
                "code": "UNAUTHORIZED",
                "message": "Invalid or missing internal API key",
            },
        )

