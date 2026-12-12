# ruff: noqa: UP007
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

HealthCheckProtocol = Literal["HTTP", "HTTPS", "TCP"]
HealthCheckStatus = Literal["healthy", "unhealthy", "impaired"]
HealthCheckSortBy = Literal[
    "name",
    "protocol",
    "status",
    "interval_seconds",
    "created_at",
    "updated_at",
]
SortOrder = Literal["asc", "desc"]


class HealthCheckCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    protocol: HealthCheckProtocol = "HTTPS"
    endpoint: str = Field(min_length=1, max_length=255)
    port: int = Field(default=443, ge=1, le=65535)
    path: str = Field(default="/", max_length=255)
    interval_seconds: Literal[10, 30] = 30
    failure_threshold: int = Field(default=3, ge=1, le=10)
    status: HealthCheckStatus = "healthy"
    comment: str = Field(default="", max_length=500)

    @field_validator("name", "endpoint", "path", "comment")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Health check name is required.")
        return value

    @field_validator("endpoint")
    @classmethod
    def _validate_endpoint(cls, value: str) -> str:
        if not value:
            raise ValueError("Endpoint is required.")
        return value


class HealthCheckUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    protocol: Optional[HealthCheckProtocol] = None
    endpoint: Optional[str] = Field(default=None, min_length=1, max_length=255)
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    path: Optional[str] = Field(default=None, max_length=255)
    interval_seconds: Optional[Literal[10, 30]] = None
    failure_threshold: Optional[int] = Field(default=None, ge=1, le=10)
    status: Optional[HealthCheckStatus] = None
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name", "endpoint", "path", "comment")
    @classmethod
    def _strip_optional(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None


class HealthCheckResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    protocol: HealthCheckProtocol
    endpoint: str
    port: int
    path: str
    interval_seconds: int
    failure_threshold: int
    status: HealthCheckStatus
    last_checked_at: datetime
    comment: str
    created_at: datetime
    updated_at: datetime


class HealthCheckSummaryResponse(BaseModel):
    total: int
    healthy: int
    unhealthy: int
    impaired: int
