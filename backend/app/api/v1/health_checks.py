from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.health_check import (
    HealthCheckCreateRequest,
    HealthCheckProtocol,
    HealthCheckResponse,
    HealthCheckSortBy,
    HealthCheckStatus,
    HealthCheckSummaryResponse,
    HealthCheckUpdateRequest,
    SortOrder,
)
from app.services.health_check_service import HealthCheckService

router = APIRouter(prefix="/health-checks", tags=["Health Checks"])


@router.get(
    "/summary",
    response_model=HealthCheckSummaryResponse,
    summary="Get simulated health check status summary counts",
)
def get_health_checks_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HealthCheckSummaryResponse:
    return HealthCheckService(db).get_summary(owner_id=current_user.id)


@router.get(
    "",
    response_model=PaginatedResponse[HealthCheckResponse],
    summary="List authenticated user's health checks",
)
def list_health_checks(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    hc_status: Optional[HealthCheckStatus] = Query(default=None, alias="status"),  # noqa: UP007
    protocol: Optional[HealthCheckProtocol] = Query(default=None),  # noqa: UP007
    sort_by: HealthCheckSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[HealthCheckResponse]:
    return HealthCheckService(db).list_health_checks(
        owner_id=current_user.id,
        search=search,
        status=hc_status,
        protocol=protocol,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=HealthCheckResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new simulated health check",
)
def create_health_check(
    payload: HealthCheckCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HealthCheckResponse:
    return HealthCheckService(db).create_health_check(owner_id=current_user.id, payload=payload)


@router.get(
    "/{check_id}",
    response_model=HealthCheckResponse,
    summary="Get a health check by ID",
)
def get_health_check(
    check_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HealthCheckResponse:
    return HealthCheckService(db).get_health_check(owner_id=current_user.id, check_id=check_id)


@router.patch(
    "/{check_id}",
    response_model=HealthCheckResponse,
    summary="Update a simulated health check",
)
def update_health_check(
    check_id: str,
    payload: HealthCheckUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HealthCheckResponse:
    return HealthCheckService(db).update_health_check(
        owner_id=current_user.id,
        check_id=check_id,
        payload=payload,
    )


@router.delete(
    "/{check_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a health check",
)
def delete_health_check(
    check_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    HealthCheckService(db).delete_health_check(owner_id=current_user.id, check_id=check_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
