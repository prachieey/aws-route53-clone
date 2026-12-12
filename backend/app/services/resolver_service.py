from __future__ import annotations

import json
import math
from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.models import ResolverEndpoint, ResolverRule
from app.repositories.resolver_repository import ResolverRepository
from app.schemas.common import PaginatedResponse
from app.schemas.resolver import (
    ResolverDirection,
    ResolverEndpointCreateRequest,
    ResolverEndpointResponse,
    ResolverEndpointSortBy,
    ResolverEndpointStatus,
    ResolverEndpointUpdateRequest,
    ResolverRuleCreateRequest,
    ResolverRuleResponse,
    ResolverRuleSortBy,
    ResolverRuleStatus,
    ResolverRuleType,
    ResolverRuleUpdateRequest,
    SortOrder,
)


def _endpoint_to_response(ep: ResolverEndpoint) -> ResolverEndpointResponse:
    return ResolverEndpointResponse(
        id=ep.id,
        owner_id=ep.owner_id,
        name=ep.name,
        direction=cast(ResolverDirection, ep.direction),
        vpc_id=ep.vpc_id,
        ip_addresses=[str(x) for x in json.loads(ep.ip_addresses_json or "[]")],
        status=cast(ResolverEndpointStatus, ep.status),
        comment=ep.comment,
        created_at=ep.created_at,
        updated_at=ep.updated_at,
    )


def _rule_to_response(rule: ResolverRule) -> ResolverRuleResponse:
    return ResolverRuleResponse(
        id=rule.id,
        owner_id=rule.owner_id,
        name=rule.name,
        domain_name=rule.domain_name,
        rule_type=cast(ResolverRuleType, rule.rule_type),
        resolver_endpoint_id=rule.resolver_endpoint_id,
        target_ips=[str(x) for x in json.loads(rule.target_ips_json or "[]")],
        associated_vpcs=[str(x) for x in json.loads(rule.associated_vpcs_json or "[]")],
        status=cast(ResolverRuleStatus, rule.status),
        comment=rule.comment,
        created_at=rule.created_at,
        updated_at=rule.updated_at,
    )


class ResolverService:
    """Business logic for simulated Route 53 Resolver Endpoints and Rules."""

    def __init__(self, db: Session) -> None:
        self._repo = ResolverRepository(db)

    def _validate_owned_endpoint_id(
        self,
        owner_id: str,
        endpoint_id: str | None,
    ) -> str | None:
        if endpoint_id is None or not endpoint_id.strip():
            return None
        cleaned = endpoint_id.strip()
        ep = self._repo.get_endpoint_for_owner(cleaned, owner_id)
        if ep is None:
            raise AppError(
                code="RESOLVER_ENDPOINT_NOT_FOUND",
                message="Referenced resolver endpoint was not found.",
                status_code=404,
            )
        return ep.id

    def list_endpoints(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        direction: ResolverDirection | None = None,
        sort_by: ResolverEndpointSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[ResolverEndpointResponse]:
        rows, total = self._repo.list_endpoints_for_owner(
            owner_id,
            search=search,
            direction=direction,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[ResolverEndpointResponse](
            items=[_endpoint_to_response(item) for item in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_endpoint(
        self,
        *,
        owner_id: str,
        payload: ResolverEndpointCreateRequest,
    ) -> ResolverEndpointResponse:
        try:
            ep = self._repo.create_endpoint(
                owner_id=owner_id,
                name=payload.name,
                direction=payload.direction,
                vpc_id=payload.vpc_id,
                ip_addresses_json=json.dumps(payload.ip_addresses),
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="RESOLVER_ENDPOINT_ALREADY_EXISTS",
                message="A resolver endpoint with this name already exists.",
                status_code=409,
            ) from exc
        return _endpoint_to_response(ep)

    def update_endpoint(
        self,
        *,
        owner_id: str,
        endpoint_id: str,
        payload: ResolverEndpointUpdateRequest,
    ) -> ResolverEndpointResponse:
        ep = self._repo.get_endpoint_for_owner(endpoint_id, owner_id)
        if ep is None:
            raise AppError(
                code="RESOLVER_ENDPOINT_NOT_FOUND",
                message="Resolver endpoint not found.",
                status_code=404,
            )
        try:
            updated = self._repo.update_endpoint(
                ep,
                name=payload.name,
                direction=payload.direction,
                vpc_id=payload.vpc_id,
                ip_addresses_json=(
                    json.dumps(payload.ip_addresses) if payload.ip_addresses is not None else None
                ),
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="RESOLVER_ENDPOINT_ALREADY_EXISTS",
                message="A resolver endpoint with this name already exists.",
                status_code=409,
            ) from exc
        return _endpoint_to_response(updated)

    def delete_endpoint(self, *, owner_id: str, endpoint_id: str) -> None:
        ep = self._repo.get_endpoint_for_owner(endpoint_id, owner_id)
        if ep is None:
            raise AppError(
                code="RESOLVER_ENDPOINT_NOT_FOUND",
                message="Resolver endpoint not found.",
                status_code=404,
            )
        self._repo.delete_endpoint(ep)

    def list_rules(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        rule_type: ResolverRuleType | None = None,
        sort_by: ResolverRuleSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[ResolverRuleResponse]:
        rows, total = self._repo.list_rules_for_owner(
            owner_id,
            search=search,
            rule_type=rule_type,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[ResolverRuleResponse](
            items=[_rule_to_response(item) for item in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_rule(
        self,
        *,
        owner_id: str,
        payload: ResolverRuleCreateRequest,
    ) -> ResolverRuleResponse:
        validated_ep_id = self._validate_owned_endpoint_id(owner_id, payload.resolver_endpoint_id)
        try:
            rule = self._repo.create_rule(
                owner_id=owner_id,
                name=payload.name,
                domain_name=payload.domain_name,
                rule_type=payload.rule_type,
                resolver_endpoint_id=validated_ep_id,
                target_ips_json=json.dumps(payload.target_ips),
                associated_vpcs_json=json.dumps(payload.associated_vpcs),
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="RESOLVER_RULE_ALREADY_EXISTS",
                message="A resolver rule with this name already exists.",
                status_code=409,
            ) from exc
        return _rule_to_response(rule)

    def update_rule(
        self,
        *,
        owner_id: str,
        rule_id: str,
        payload: ResolverRuleUpdateRequest,
    ) -> ResolverRuleResponse:
        rule = self._repo.get_rule_for_owner(rule_id, owner_id)
        if rule is None:
            raise AppError(
                code="RESOLVER_RULE_NOT_FOUND",
                message="Resolver rule not found.",
                status_code=404,
            )

        update_ep = "resolver_endpoint_id" in payload.model_fields_set
        validated_ep_id = (
            self._validate_owned_endpoint_id(owner_id, payload.resolver_endpoint_id)
            if update_ep
            else None
        )

        try:
            updated = self._repo.update_rule(
                rule,
                name=payload.name,
                domain_name=payload.domain_name,
                rule_type=payload.rule_type,
                resolver_endpoint_id=validated_ep_id,
                update_endpoint_id=update_ep,
                target_ips_json=(
                    json.dumps(payload.target_ips) if payload.target_ips is not None else None
                ),
                associated_vpcs_json=(
                    json.dumps(payload.associated_vpcs)
                    if payload.associated_vpcs is not None
                    else None
                ),
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="RESOLVER_RULE_ALREADY_EXISTS",
                message="A resolver rule with this name already exists.",
                status_code=409,
            ) from exc
        return _rule_to_response(updated)

    def delete_rule(self, *, owner_id: str, rule_id: str) -> None:
        rule = self._repo.get_rule_for_owner(rule_id, owner_id)
        if rule is None:
            raise AppError(
                code="RESOLVER_RULE_NOT_FOUND",
                message="Resolver rule not found.",
                status_code=404,
            )
        self._repo.delete_rule(rule)
