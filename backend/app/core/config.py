from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.security import (
    DEFAULT_PBKDF2_ITERATIONS,
    MAX_PBKDF2_ITERATIONS,
    MIN_PBKDF2_ITERATIONS,
)

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and optional .env file."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = Field(default="AWS Route 53 Clone API")
    app_env: str = Field(default="development")
    api_v1_prefix: str = Field(default="/api/v1")

    database_url: str = Field(default=f"sqlite:///{BACKEND_ROOT / 'data' / 'route53.db'}")
    cors_origins: str = Field(
        default="http://localhost:3001,http://127.0.0.1:3001,http://localhost:3000"
    )

    session_cookie_name: str = Field(default="route53_session")
    session_ttl_hours: int = Field(default=24, ge=1, le=720)
    cookie_secure: bool = Field(default=False)
    pbkdf2_iterations: int = Field(
        default=DEFAULT_PBKDF2_ITERATIONS,
        ge=MIN_PBKDF2_ITERATIONS,
        le=MAX_PBKDF2_ITERATIONS,
    )

    seed_demo_account: bool = Field(default=True)
    demo_user_email: str = Field(default="admin@route53.local")
    demo_user_password: str = Field(default="")
    demo_user_name: str = Field(default="Route 53 Admin")

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        from app.db.database import validate_sqlite_database_url

        return validate_sqlite_database_url(value)

    @field_validator("cors_origins")
    @classmethod
    def validate_cors_origins(cls, value: str) -> str:
        origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        if not origins:
            raise ValueError("CORS_ORIGINS must specify at least one explicit origin.")
        for origin in origins:
            if "*" in origin:
                raise ValueError(
                    "Wildcard origins are not permitted in CORS_ORIGINS "
                    "when credentials are enabled."
                )
        return ",".join(origins)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def effective_cookie_secure(self) -> bool:
        """Always enforce Secure cookies in production environments."""
        return self.cookie_secure or self.app_env.strip().lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
