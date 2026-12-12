from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.domain import normalize_domain_name

HostedZoneType = Literal["public", "private"]
HostedZoneSortBy = Literal["name", "zone_type", "record_count", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]


class HostedZoneCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=3, max_length=255)
    zone_type: HostedZoneType = "public"
    comment: str = Field(default="", max_length=1024)

    @field_validator("name")
    @classmethod
    def validate_and_normalize_name(cls, value: str) -> str:
        return normalize_domain_name(value, allow_wildcard=False, allow_underscores=False)

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: str) -> str:
        return value.strip()


class HostedZoneUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    zone_type: Optional[HostedZoneType] = None  # noqa: UP007
    comment: Optional[str] = Field(default=None, max_length=1024)  # noqa: UP007

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> HostedZoneUpdateRequest:
        if self.zone_type is None and self.comment is None:
            raise ValueError(
                "At least one editable field ('zone_type' or 'comment') must be provided."
            )
        return self


class HostedZoneResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    zone_type: HostedZoneType
    comment: str
    record_count: int
    created_at: datetime
    updated_at: datetime
