"""Application Configuration driven by environment variables using Pydantic Settings."""

import json
from typing import Annotated, Any, List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8000",
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Core App Settings
    APP_NAME: str = "NeuroRoute AI"
    APP_VERSION: str = "1.0.0"
    APP_ENV: str = "development"
    APP_DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    SECRET_KEY: str = "neuroroute-insecure-dev-secret-key-change-in-production-32c"

    # CORS Configuration (accepts JSON array, comma-separated string, or single URL)
    CORS_ORIGINS: Annotated[List[str], NoDecode] = list(DEFAULT_CORS_ORIGINS)

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> List[str]:
        if isinstance(value, list):
            cleaned = [str(v).strip().rstrip("/") for v in value if str(v).strip()]
            return cleaned or list(DEFAULT_CORS_ORIGINS)
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return list(DEFAULT_CORS_ORIGINS)
            if raw.startswith("["):
                try:
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        cleaned = [str(v).strip().rstrip("/") for v in parsed if str(v).strip()]
                        return cleaned or list(DEFAULT_CORS_ORIGINS)
                except Exception:
                    raw = raw.strip("[]")
            cleaned = [
                part.strip().strip("\"'").rstrip("/")
                for part in raw.split(",")
                if part.strip().strip("\"'")
            ]
            return cleaned or list(DEFAULT_CORS_ORIGINS)
        return list(DEFAULT_CORS_ORIGINS)

    # Database Settings (Dual-mode: SQLite local / PostgreSQL Supabase)
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./data/neuroroute.db",
        description="Database connection string (sqlite+aiosqlite or postgresql+asyncpg)",
    )

    # Google Gemini Models (Primary Provider)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL_LIGHT: str = "gemini-3.5-flash-lite"
    GEMINI_MODEL_STANDARD: str = "gemini-3.5-flash"
    GEMINI_MODEL_ADVANCED: str = "gemini-3.6-flash"

    # Optional Providers
    GROQ_API_KEY: str = ""
    GROQ_MODEL_LIGHT: str = "openai/gpt-oss-20b"
    GROQ_MODEL_STANDARD: str = "openai/gpt-oss-120b"
    GROQ_MODEL_ADVANCED: str = "openai/gpt-oss-120b"
    OPENROUTER_API_KEY: str = ""
    NEUROROUTE_GATEWAY_KEY: str = ""

    # Pricing Configuration (USD per 1 Million Tokens: [Input, Output])
    PRICING_GEMINI_LIGHT_INPUT: float = 0.075
    PRICING_GEMINI_LIGHT_OUTPUT: float = 0.30
    PRICING_GEMINI_STANDARD_INPUT: float = 0.15
    PRICING_GEMINI_STANDARD_OUTPUT: float = 0.60
    PRICING_GEMINI_ADVANCED_INPUT: float = 1.25
    PRICING_GEMINI_ADVANCED_OUTPUT: float = 5.00

    PRICING_GROQ_LIGHT_INPUT: float = 0.075
    PRICING_GROQ_LIGHT_OUTPUT: float = 0.30
    PRICING_GROQ_STANDARD_INPUT: float = 0.15
    PRICING_GROQ_STANDARD_OUTPUT: float = 0.60

    # Execution & Safety Guardrails
    PYTHON_EXECUTION_TIMEOUT: float = 5.0
    MAX_EXECUTION_TIME: float = 60.0
    MAX_MODEL_CALLS: int = 5
    MAX_TOOL_CALLS: int = 8
    MAX_ESCALATIONS: int = 2
    MAX_TOKEN_BUDGET: int = 30000
    MAX_REQUEST_COST: float = 0.50

    # Observability (Langfuse optional)
    LANGFUSE_PUBLIC_KEY: str = ""
    LANGFUSE_SECRET_KEY: str = ""
    LANGFUSE_HOST: str = "https://cloud.langfuse.com"


settings = Settings()

