from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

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
    cors_origins: str = Field(default="http://localhost:3000")

    session_cookie_name: str = Field(default="route53_session")
    session_ttl_hours: int = Field(default=24, ge=1, le=720)
    cookie_secure: bool = Field(default=False)

    demo_user_email: str = Field(default="admin@route53.local")
    demo_user_password: str = Field(default="")
    demo_user_name: str = Field(default="Route 53 Admin")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
