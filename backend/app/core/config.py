"""Settings for the API, the Alembic CLI and the import script: the ONE place env vars are read.

Every consumer gets them from `get_settings()`. Values come from the process environment first,
then from the shared `.env` at the repo root (the same file docker-compose and Vite read).
"""

from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent

DEFAULT_CACHE_TTL_MS = 60_000
DEFAULT_CACHE_NAMESPACE = "nutrition"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Absolute, so it works whatever the working directory (backend/ or the repo root).
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    port: int = 3000

    db_host: str = "localhost"
    db_port: int = 5432
    db_username: str = "nutrition"
    db_password: str = "nutrition"
    db_name: str = "nutrition_tracker"
    db_logging: bool = False

    redis_url: str | None = Field(
        default=None,
        description="Redis connection URL. Unset or blank disables Redis (no client, no check).",
    )
    cache_ttl_ms: int = Field(
        default=DEFAULT_CACHE_TTL_MS,
        description="Default cache TTL in MILLISECONDS, for when a cache is added.",
    )
    cache_namespace: str = Field(
        default=DEFAULT_CACHE_NAMESPACE,
        description="Prefix for cache keys in Redis (`<namespace>::<key>`).",
    )

    @field_validator("db_logging", mode="before")
    @classmethod
    def _db_logging(cls, value: Any) -> bool:
        # Only the exact string "true" turns SQL logging on, as before.
        return value is True or value == "true"

    @field_validator("redis_url", mode="before")
    @classmethod
    def _redis_url(cls, value: Any) -> str | None:
        text = str(value).strip() if value is not None else ""
        return text or None

    @field_validator("cache_ttl_ms", mode="before")
    @classmethod
    def _cache_ttl_ms(cls, value: Any) -> int:
        # A missing, non-numeric or non-positive TTL falls back to the default instead of failing.
        try:
            ttl = float(value)
        except (TypeError, ValueError):
            return DEFAULT_CACHE_TTL_MS
        return int(ttl) if ttl > 0 and ttl != float("inf") else DEFAULT_CACHE_TTL_MS

    @field_validator("cache_namespace", mode="before")
    @classmethod
    def _cache_namespace(cls, value: Any) -> str:
        text = str(value).strip() if value is not None else ""
        return text or DEFAULT_CACHE_NAMESPACE

    @property
    def database_url(self) -> URL:
        """Postgres URL for SQLAlchemy (psycopg 3), as a `URL` so credentials need no escaping."""
        return URL.create(
            "postgresql+psycopg",
            username=self.db_username,
            password=self.db_password,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
