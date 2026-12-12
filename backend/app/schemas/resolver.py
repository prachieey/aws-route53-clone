# ruff: noqa: UP007
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

ResolverDirection = Literal["INBOUND", "OUTBOUND"]
ResolverEndpointStatus = Literal["OPERATIONAL", "CREATING", "ACTION_NEEDED"]
ResolverRuleType = Literal["FORWARD", "SYSTEM", "RECURSIVE"]
ResolverRuleStatus = Literal["COMPLETE", "FAILED"]
ResolverEndpointSortBy = Literal["name", "direction", "vpc_id", "status", "created_at"]
ResolverRuleSortBy = Literal["name", "domain_name", "rule_type", "status", "created_at"]
SortOrder = Literal["asc", "desc"]


class ResolverEndpointCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    direction: ResolverDirection = "INBOUND"
    vpc_id: str = Field(min_length=1, max_length=64)
    ip_addresses: list[str] = Field(default_factory=list, max_length=20)
    status: ResolverEndpointStatus = "OPERATIONAL"
    comment: str = Field(default="", max_length=500)

    @field_validator("name", "vpc_id", "comment")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Endpoint name is required.")
        return value

    @field_validator("vpc_id")
    @classmethod
    def _validate_vpc(cls, value: str) -> str:
        if not value:
            raise ValueError("VPC ID is required.")
        return value

    @field_validator("ip_addresses")
    @classmethod
    def _clean_ips(cls, value: list[str]) -> list[str]:
        return [item.strip() for item in value if item.strip()]


class ResolverEndpointUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    direction: Optional[ResolverDirection] = None
    vpc_id: Optional[str] = Field(default=None, min_length=1, max_length=64)
    ip_addresses: Optional[list[str]] = Field(default=None, max_length=20)
    status: Optional[ResolverEndpointStatus] = None
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name", "vpc_id", "comment")
    @classmethod
    def _strip_optional(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None

    @field_validator("ip_addresses")
    @classmethod
    def _clean_ips(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        return [item.strip() for item in value if item.strip()]


class ResolverEndpointResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    direction: ResolverDirection
    vpc_id: str
    ip_addresses: list[str]
    status: ResolverEndpointStatus
    comment: str
    created_at: datetime
    updated_at: datetime


class ResolverRuleCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    domain_name: str = Field(min_length=1, max_length=255)
    rule_type: ResolverRuleType = "FORWARD"
    resolver_endpoint_id: Optional[str] = None
    target_ips: list[str] = Field(default_factory=list, max_length=20)
    associated_vpcs: list[str] = Field(default_factory=list, max_length=20)
    status: ResolverRuleStatus = "COMPLETE"
    comment: str = Field(default="", max_length=500)

    @field_validator("name", "domain_name", "comment")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("domain_name")
    @classmethod
    def _lower_domain(cls, value: str) -> str:
        cleaned = value.strip().lower().rstrip(".")
        if not cleaned:
            raise ValueError("Domain name is required.")
        return cleaned

    @field_validator("target_ips", "associated_vpcs")
    @classmethod
    def _clean_list(cls, value: list[str]) -> list[str]:
        return [item.strip() for item in value if item.strip()]


class ResolverRuleUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    domain_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    rule_type: Optional[ResolverRuleType] = None
    resolver_endpoint_id: Optional[str] = None
    target_ips: Optional[list[str]] = Field(default=None, max_length=20)
    associated_vpcs: Optional[list[str]] = Field(default=None, max_length=20)
    status: Optional[ResolverRuleStatus] = None
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name", "comment")
    @classmethod
    def _strip_optional(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None

    @field_validator("domain_name")
    @classmethod
    def _lower_domain(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip().lower().rstrip(".")
        if not cleaned:
            raise ValueError("Domain name cannot be empty.")
        return cleaned

    @field_validator("target_ips", "associated_vpcs")
    @classmethod
    def _clean_list(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        return [item.strip() for item in value if item.strip()]


class ResolverRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    name: str
    domain_name: str
    rule_type: ResolverRuleType
    resolver_endpoint_id: Optional[str]
    target_ips: list[str]
    associated_vpcs: list[str]
    status: ResolverRuleStatus
    comment: str
    created_at: datetime
    updated_at: datetime
