from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.dns_record import (
    DnsRecordCreateRequest,
    DnsRecordResponse,
    DnsRecordSortBy,
    DnsRecordType,
    DnsRecordUpdateRequest,
    SortOrder,
)
from app.services.dns_record_service import DnsRecordService

router = APIRouter(
    prefix="/hosted-zones/{zone_id}/records",
    tags=["DNS Records"],
)


@router.get(
    "",
    response_model=PaginatedResponse[DnsRecordResponse],
    summary="List DNS records in an owned hosted zone",
)
def list_dns_records(
    zone_id: str,
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    record_type: Optional[DnsRecordType] = Query(default=None),  # noqa: UP007
    sort_by: DnsRecordSortBy = Query(default="name"),
    sort_order: SortOrder = Query(default="asc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[DnsRecordResponse]:
    service = DnsRecordService(db)
    return service.list_records(
        owner_id=current_user.id,
        zone_id=zone_id,
        search=search,
        record_type=record_type,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=DnsRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a DNS record in an owned hosted zone",
)
def create_dns_record(
    zone_id: str,
    payload: DnsRecordCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DnsRecordResponse:
    service = DnsRecordService(db)
    return service.create_record(owner_id=current_user.id, zone_id=zone_id, payload=payload)


@router.get(
    "/{record_id}",
    response_model=DnsRecordResponse,
    summary="Get a DNS record by ID within an owned hosted zone",
)
def get_dns_record(
    zone_id: str,
    record_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DnsRecordResponse:
    service = DnsRecordService(db)
    return service.get_record(
        owner_id=current_user.id,
        zone_id=zone_id,
        record_id=record_id,
    )


@router.patch(
    "/{record_id}",
    response_model=DnsRecordResponse,
    summary="Update a DNS record within an owned hosted zone",
)
def update_dns_record(
    zone_id: str,
    record_id: str,
    payload: DnsRecordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DnsRecordResponse:
    service = DnsRecordService(db)
    return service.update_record(
        owner_id=current_user.id,
        zone_id=zone_id,
        record_id=record_id,
        payload=payload,
    )


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a DNS record from an owned hosted zone",
)
def delete_dns_record(
    zone_id: str,
    record_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    service = DnsRecordService(db)
    service.delete_record(
        owner_id=current_user.id,
        zone_id=zone_id,
        record_id=record_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
