from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.hosted_zone import (
    HostedZoneCreateRequest,
    HostedZoneResponse,
    HostedZoneSortBy,
    HostedZoneType,
    HostedZoneUpdateRequest,
    SortOrder,
)
from app.services.hosted_zone_service import HostedZoneService

router = APIRouter(prefix="/hosted-zones", tags=["Hosted Zones"])


@router.get(
    "",
    response_model=PaginatedResponse[HostedZoneResponse],
    summary="List authenticated user's hosted zones",
)
def list_hosted_zones(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    zone_type: Optional[HostedZoneType] = Query(default=None),  # noqa: UP007
    sort_by: HostedZoneSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[HostedZoneResponse]:
    service = HostedZoneService(db)
    return service.list_zones(
        owner_id=current_user.id,
        search=search,
        zone_type=zone_type,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=HostedZoneResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new hosted zone",
)
def create_hosted_zone(
    payload: HostedZoneCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HostedZoneResponse:
    service = HostedZoneService(db)
    return service.create_zone(owner_id=current_user.id, payload=payload)


@router.get(
    "/{zone_id}",
    response_model=HostedZoneResponse,
    summary="Get a hosted zone by ID",
)
def get_hosted_zone(
    zone_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HostedZoneResponse:
    service = HostedZoneService(db)
    return service.get_zone(owner_id=current_user.id, zone_id=zone_id)


@router.patch(
    "/{zone_id}",
    response_model=HostedZoneResponse,
    summary="Update editable metadata of a hosted zone",
)
def update_hosted_zone(
    zone_id: str,
    payload: HostedZoneUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HostedZoneResponse:
    service = HostedZoneService(db)
    return service.update_zone(owner_id=current_user.id, zone_id=zone_id, payload=payload)


@router.delete(
    "/{zone_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a hosted zone and cascade its DNS records",
)
def delete_hosted_zone(
    zone_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    service = HostedZoneService(db)
    service.delete_zone(owner_id=current_user.id, zone_id=zone_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
