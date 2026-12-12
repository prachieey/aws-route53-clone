from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    StrictStr,
    field_validator,
    model_validator,
)

from app.core.dns_validation import (
    DEFAULT_TTL,
    MAX_RECORD_VALUES,
    MAX_TTL,
    MIN_TTL,
    DnsRecordType,
    RoutingPolicy,
    validate_record_values,
)
from app.schemas.hosted_zone import SortOrder

DnsRecordSortBy = Literal["name", "record_type", "ttl", "created_at", "updated_at"]

__all__ = [
    "DnsRecordCreateRequest",
    "DnsRecordResponse",
    "DnsRecordSortBy",
    "DnsRecordType",
    "DnsRecordUpdateRequest",
    "RoutingPolicy",
    "SortOrder",
]


class DnsRecordCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: StrictStr = Field(min_length=1, max_length=255)
    record_type: DnsRecordType
    ttl: StrictInt = Field(default=DEFAULT_TTL, ge=MIN_TTL, le=MAX_TTL)
    values: list[StrictStr] = Field(min_length=1, max_length=MAX_RECORD_VALUES)
    routing_policy: RoutingPolicy = "simple"
    comment: StrictStr = Field(default="", max_length=1024)

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def validate_and_canonicalize_values(self) -> DnsRecordCreateRequest:
        self.values = validate_record_values(self.record_type, self.values)
        return self


class DnsRecordUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[StrictStr] = Field(default=None, min_length=1, max_length=255)  # noqa: UP007
    record_type: Optional[DnsRecordType] = None  # noqa: UP007
    ttl: Optional[StrictInt] = Field(default=None, ge=MIN_TTL, le=MAX_TTL)  # noqa: UP007
    values: Optional[list[StrictStr]] = Field(  # noqa: UP007
        default=None,
        min_length=1,
        max_length=MAX_RECORD_VALUES,
    )
    routing_policy: Optional[RoutingPolicy] = None  # noqa: UP007
    comment: Optional[StrictStr] = Field(default=None, max_length=1024)  # noqa: UP007

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_non_null_editable_fields(self) -> DnsRecordUpdateRequest:
        if not self.model_fields_set:
            raise ValueError(
                "At least one editable field ('name', 'record_type', 'ttl', 'values', "
                "'routing_policy', or 'comment') must be provided."
            )
        for field_name in self.model_fields_set:
            if getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self


class DnsRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    hosted_zone_id: str
    name: str
    record_type: DnsRecordType
    ttl: int
    values: list[str]
    routing_policy: RoutingPolicy
    comment: str
    created_at: datetime
    updated_at: datetime
