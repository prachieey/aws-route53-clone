# ruff: noqa: UP007
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

ProfileStatus = Literal["COMPLETE", "FAILED"]
ProfileResourceType = Literal[
    "VPC",
    "HOSTED_ZONE",
    "RESOLVER_RULE",
    "FIREWALL_RULE_GROUP",
]
ProfileSortBy = Literal["name", "status", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]


class ProfileAssociationCreateRequest(BaseModel):
    resource_type: ProfileResourceType
    resource_id: str = Field(min_length=1, max_length=128)
    resource_name: str = Field(default="", max_length=128)

    @field_validator("resource_id", "resource_name")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("resource_id")
    @classmethod
    def _validate_resource_id(cls, value: str) -> str:
        if not value:
            raise ValueError("Resource ID is required.")
        return value


class ProfileAssociationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    profile_id: str
    resource_type: ProfileResourceType
    resource_id: str
    resource_name: str
    created_at: datetime


class ProfileCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    status: ProfileStatus = "COMPLETE"
    comment: str = Field(default="", max_length=500)

    @field_validator("name", "comment")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Profile name is required.")
        return value


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    status: Optional[ProfileStatus] = None
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name", "comment")
    @classmethod
    def _strip_optional(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    status: ProfileStatus
    comment: str
    association_count: int
    associations: list[ProfileAssociationResponse]
    created_at: datetime
    updated_at: datetime
