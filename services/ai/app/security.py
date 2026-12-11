"""Internal service authentication dependency for FastAPI endpoints (AI-10)."""

from __future__ import annotations

import hmac

from fastapi import Header, HTTPException

import app.config as app_config


def verify_internal_api_key(
    x_internal_api_key: str | None = Header(default=None, alias="X-Internal-API-Key"),
) -> None:
    """Require X-Internal-API-Key when AI_INTERNAL_API_KEY is configured."""
    expected = app_config.settings.ai_internal_api_key.strip()
    if not expected:
        return

    provided = (x_internal_api_key or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=401,
            detail={
                "code": "UNAUTHORIZED",
                "message": "Invalid or missing internal API key",
            },
        )

