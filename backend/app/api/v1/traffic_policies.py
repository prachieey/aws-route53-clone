from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.traffic_policy import (
    SortOrder,
    TrafficPolicyCreateRequest,
    TrafficPolicyResponse,
    TrafficPolicyRoutingType,
    TrafficPolicySortBy,
    TrafficPolicyUpdateRequest,
)
from app.services.traffic_policy_service import TrafficPolicyService

router = APIRouter(prefix="/traffic-policies", tags=["Traffic Policies"])


@router.get(
    "",
    response_model=PaginatedResponse[TrafficPolicyResponse],
    summary="List authenticated user's traffic policies",
)
def list_traffic_policies(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    routing_type: Optional[TrafficPolicyRoutingType] = Query(default=None),  # noqa: UP007
    sort_by: TrafficPolicySortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[TrafficPolicyResponse]:
    return TrafficPolicyService(db).list_policies(
        owner_id=current_user.id,
        search=search,
        routing_type=routing_type,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=TrafficPolicyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new simulated traffic policy",
)
def create_traffic_policy(
    payload: TrafficPolicyCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrafficPolicyResponse:
    return TrafficPolicyService(db).create_policy(owner_id=current_user.id, payload=payload)


@router.get(
    "/{policy_id}",
    response_model=TrafficPolicyResponse,
    summary="Get a traffic policy by ID",
)
def get_traffic_policy(
    policy_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrafficPolicyResponse:
    return TrafficPolicyService(db).get_policy(owner_id=current_user.id, policy_id=policy_id)


@router.patch(
    "/{policy_id}",
    response_model=TrafficPolicyResponse,
    summary="Update a traffic policy (optionally publishing a new version)",
)
def update_traffic_policy(
    policy_id: str,
    payload: TrafficPolicyUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrafficPolicyResponse:
    return TrafficPolicyService(db).update_policy(
        owner_id=current_user.id,
        policy_id=policy_id,
        payload=payload,
    )


@router.delete(
    "/{policy_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a traffic policy",
)
def delete_traffic_policy(
    policy_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    TrafficPolicyService(db).delete_policy(owner_id=current_user.id, policy_id=policy_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
