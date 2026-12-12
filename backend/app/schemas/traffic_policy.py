# ruff: noqa: UP007
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

TrafficPolicyRoutingType = Literal[
    "weighted",
    "latency",
    "failover",
    "geolocation",
    "geoproximity",
]
TrafficPolicySortBy = Literal["name", "routing_type", "version", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]


class TrafficPolicyEndpoint(BaseModel):
    target: str = Field(min_length=1, max_length=255)
    weight: Optional[int] = Field(default=None, ge=0, le=255)
    region: Optional[str] = Field(default=None, max_length=64)
    failover_role: Optional[Literal["primary", "secondary"]] = None

    @field_validator("target")
    @classmethod
    def _strip_target(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Endpoint target cannot be empty.")
        return cleaned

    @field_validator("region")
    @classmethod
    def _strip_region(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TrafficPolicyCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    routing_type: TrafficPolicyRoutingType = "weighted"
    comment: str = Field(default="", max_length=500)
    endpoints: list[TrafficPolicyEndpoint] = Field(default_factory=list, max_length=50)
    associated_records: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("name", "comment")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Policy name is required.")
        return value

    @field_validator("associated_records")
    @classmethod
    def _clean_records(cls, value: list[str]) -> list[str]:
        return [item.strip() for item in value if item.strip()]


class TrafficPolicyUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    routing_type: Optional[TrafficPolicyRoutingType] = None
    comment: Optional[str] = Field(default=None, max_length=500)
    endpoints: Optional[list[TrafficPolicyEndpoint]] = Field(default=None, max_length=50)
    associated_records: Optional[list[str]] = Field(default=None, max_length=50)
    bump_version: bool = True

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Policy name cannot be empty.")
        return cleaned

    @field_validator("comment")
    @classmethod
    def _strip_comment(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None

    @field_validator("associated_records")
    @classmethod
    def _clean_records(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        return [item.strip() for item in value if item.strip()]


class TrafficPolicyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    routing_type: TrafficPolicyRoutingType
    version: int
    comment: str
    endpoints: list[TrafficPolicyEndpoint]
    associated_records: list[str]
    created_at: datetime
    updated_at: datetime
