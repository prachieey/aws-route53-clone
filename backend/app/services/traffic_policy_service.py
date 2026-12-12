from __future__ import annotations

import json
import math
from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.models import TrafficPolicy
from app.repositories.traffic_policy_repository import TrafficPolicyRepository
from app.schemas.common import PaginatedResponse
from app.schemas.traffic_policy import (
    SortOrder,
    TrafficPolicyCreateRequest,
    TrafficPolicyEndpoint,
    TrafficPolicyResponse,
    TrafficPolicyRoutingType,
    TrafficPolicySortBy,
    TrafficPolicyUpdateRequest,
)


def _to_response(policy: TrafficPolicy) -> TrafficPolicyResponse:
    raw_endpoints = json.loads(policy.endpoints_json or "[]")
    raw_records = json.loads(policy.associated_records_json or "[]")
    return TrafficPolicyResponse(
        id=policy.id,
        owner_id=policy.owner_id,
        name=policy.name,
        routing_type=cast(TrafficPolicyRoutingType, policy.routing_type),
        version=policy.version,
        comment=policy.comment,
        endpoints=[TrafficPolicyEndpoint.model_validate(item) for item in raw_endpoints],
        associated_records=[str(item) for item in raw_records],
        created_at=policy.created_at,
        updated_at=policy.updated_at,
    )


class TrafficPolicyService:
    """Business logic for simulated Route 53 Traffic Policies."""

    def __init__(self, db: Session) -> None:
        self._repo = TrafficPolicyRepository(db)

    def list_policies(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        routing_type: TrafficPolicyRoutingType | None = None,
        sort_by: TrafficPolicySortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[TrafficPolicyResponse]:
        rows, total = self._repo.list_for_owner(
            owner_id,
            search=search,
            routing_type=routing_type,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[TrafficPolicyResponse](
            items=[_to_response(item) for item in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_policy(self, *, owner_id: str, policy_id: str) -> TrafficPolicyResponse:
        policy = self._repo.get_by_id_for_owner(policy_id, owner_id)
        if policy is None:
            raise AppError(
                code="TRAFFIC_POLICY_NOT_FOUND",
                message="Traffic policy not found.",
                status_code=404,
            )
        return _to_response(policy)

    def create_policy(
        self,
        *,
        owner_id: str,
        payload: TrafficPolicyCreateRequest,
    ) -> TrafficPolicyResponse:
        endpoints_json = json.dumps([ep.model_dump() for ep in payload.endpoints])
        records_json = json.dumps(payload.associated_records)
        try:
            policy = self._repo.create(
                owner_id=owner_id,
                name=payload.name,
                routing_type=payload.routing_type,
                comment=payload.comment,
                endpoints_json=endpoints_json,
                associated_records_json=records_json,
            )
        except IntegrityError as exc:
            raise AppError(
                code="TRAFFIC_POLICY_ALREADY_EXISTS",
                message="A traffic policy with this name already exists.",
                status_code=409,
            ) from exc
        return _to_response(policy)

    def update_policy(
        self,
        *,
        owner_id: str,
        policy_id: str,
        payload: TrafficPolicyUpdateRequest,
    ) -> TrafficPolicyResponse:
        policy = self._repo.get_by_id_for_owner(policy_id, owner_id)
        if policy is None:
            raise AppError(
                code="TRAFFIC_POLICY_NOT_FOUND",
                message="Traffic policy not found.",
                status_code=404,
            )

        endpoints_json = (
            json.dumps([ep.model_dump() for ep in payload.endpoints])
            if payload.endpoints is not None
            else None
        )
        records_json = (
            json.dumps(payload.associated_records)
            if payload.associated_records is not None
            else None
        )

        try:
            updated = self._repo.update(
                policy,
                name=payload.name,
                routing_type=payload.routing_type,
                comment=payload.comment,
                endpoints_json=endpoints_json,
                associated_records_json=records_json,
                bump_version=payload.bump_version,
            )
        except IntegrityError as exc:
            raise AppError(
                code="TRAFFIC_POLICY_ALREADY_EXISTS",
                message="A traffic policy with this name already exists.",
                status_code=409,
            ) from exc
        return _to_response(updated)

    def delete_policy(self, *, owner_id: str, policy_id: str) -> None:
        policy = self._repo.get_by_id_for_owner(policy_id, owner_id)
        if policy is None:
            raise AppError(
                code="TRAFFIC_POLICY_NOT_FOUND",
                message="Traffic policy not found.",
                status_code=404,
            )
        self._repo.delete(policy)
