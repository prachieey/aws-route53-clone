from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.resolver import (
    ResolverDirection,
    ResolverEndpointCreateRequest,
    ResolverEndpointResponse,
    ResolverEndpointSortBy,
    ResolverEndpointUpdateRequest,
    ResolverRuleCreateRequest,
    ResolverRuleResponse,
    ResolverRuleSortBy,
    ResolverRuleType,
    ResolverRuleUpdateRequest,
    SortOrder,
)
from app.services.resolver_service import ResolverService

router = APIRouter(prefix="/resolver", tags=["Resolver"])


@router.get(
    "/endpoints",
    response_model=PaginatedResponse[ResolverEndpointResponse],
    summary="List simulated resolver endpoints",
)
def list_resolver_endpoints(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    direction: Optional[ResolverDirection] = Query(default=None),  # noqa: UP007
    sort_by: ResolverEndpointSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ResolverEndpointResponse]:
    return ResolverService(db).list_endpoints(
        owner_id=current_user.id,
        search=search,
        direction=direction,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/endpoints",
    response_model=ResolverEndpointResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a simulated resolver endpoint",
)
def create_resolver_endpoint(
    payload: ResolverEndpointCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResolverEndpointResponse:
    return ResolverService(db).create_endpoint(owner_id=current_user.id, payload=payload)


@router.patch(
    "/endpoints/{endpoint_id}",
    response_model=ResolverEndpointResponse,
    summary="Update a simulated resolver endpoint",
)
def update_resolver_endpoint(
    endpoint_id: str,
    payload: ResolverEndpointUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResolverEndpointResponse:
    return ResolverService(db).update_endpoint(
        owner_id=current_user.id,
        endpoint_id=endpoint_id,
        payload=payload,
    )


@router.delete(
    "/endpoints/{endpoint_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a simulated resolver endpoint",
)
def delete_resolver_endpoint(
    endpoint_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    ResolverService(db).delete_endpoint(owner_id=current_user.id, endpoint_id=endpoint_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/rules",
    response_model=PaginatedResponse[ResolverRuleResponse],
    summary="List simulated resolver rules",
)
def list_resolver_rules(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    rule_type: Optional[ResolverRuleType] = Query(default=None),  # noqa: UP007
    sort_by: ResolverRuleSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ResolverRuleResponse]:
    return ResolverService(db).list_rules(
        owner_id=current_user.id,
        search=search,
        rule_type=rule_type,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/rules",
    response_model=ResolverRuleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a simulated resolver rule",
)
def create_resolver_rule(
    payload: ResolverRuleCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResolverRuleResponse:
    return ResolverService(db).create_rule(owner_id=current_user.id, payload=payload)


@router.patch(
    "/rules/{rule_id}",
    response_model=ResolverRuleResponse,
    summary="Update a simulated resolver rule",
)
def update_resolver_rule(
    rule_id: str,
    payload: ResolverRuleUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResolverRuleResponse:
    return ResolverService(db).update_rule(
        owner_id=current_user.id,
        rule_id=rule_id,
        payload=payload,
    )


@router.delete(
    "/rules/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a simulated resolver rule",
)
def delete_resolver_rule(
    rule_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    ResolverService(db).delete_rule(owner_id=current_user.id, rule_id=rule_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
