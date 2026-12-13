from __future__ import annotations

import math

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.domain import deserialize_hosted_zone_nameservers
from app.core.exceptions import AppError
from app.db.models import HostedZone
from app.repositories.hosted_zone_repository import HostedZoneRepository
from app.schemas.common import PaginatedResponse
from app.schemas.hosted_zone import (
    HostedZoneCreateRequest,
    HostedZoneResponse,
    HostedZoneSortBy,
    HostedZoneType,
    HostedZoneUpdateRequest,
    SortOrder,
)


def _deserialize_nameservers(nameservers_json: str) -> list[str]:
    try:
        return deserialize_hosted_zone_nameservers(nameservers_json)
    except ValueError as exc:
        raise AppError(
            code="CORRUPTED_HOSTED_ZONE_DATA",
            message="Stored hosted zone nameservers are corrupted and cannot be read.",
            status_code=500,
        ) from exc


def _to_response(zone: HostedZone, record_count: int) -> HostedZoneResponse:
    return HostedZoneResponse(
        id=zone.id,
        owner_id=zone.owner_id,
        name=zone.name,
        zone_type=zone.zone_type,  # type: ignore[arg-type]
        comment=zone.comment,
        nameservers=_deserialize_nameservers(zone.nameservers_json),
        record_count=record_count,
        created_at=zone.created_at,
        updated_at=zone.updated_at,
    )


class HostedZoneService:
    """Business logic for owner-scoped Hosted Zone CRUD, search, sorting, and pagination."""

    def __init__(self, db: Session) -> None:
        self._repo = HostedZoneRepository(db)

    def list_zones(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        zone_type: HostedZoneType | None = None,
        sort_by: HostedZoneSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[HostedZoneResponse]:
        rows, total = self._repo.list_for_owner(
            owner_id,
            search=search,
            zone_type=zone_type,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[HostedZoneResponse](
            items=[_to_response(zone, count) for zone, count in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def create_zone(
        self,
        *,
        owner_id: str,
        payload: HostedZoneCreateRequest,
    ) -> HostedZoneResponse:
        try:
            zone = self._repo.create(
                owner_id=owner_id,
                name=payload.name,
                zone_type=payload.zone_type,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="HOSTED_ZONE_ALREADY_EXISTS",
                message="A hosted zone with this domain name already exists.",
                status_code=409,
            ) from exc

        return _to_response(zone, 0)

    def get_zone(self, *, owner_id: str, zone_id: str) -> HostedZoneResponse:
        result = self._repo.get_by_id_for_owner(zone_id, owner_id)
        if result is None:
            raise AppError(
                code="HOSTED_ZONE_NOT_FOUND",
                message="Hosted zone not found.",
                status_code=404,
            )
        zone, record_count = result
        return _to_response(zone, record_count)

    def update_zone(
        self,
        *,
        owner_id: str,
        zone_id: str,
        payload: HostedZoneUpdateRequest,
    ) -> HostedZoneResponse:
        result = self._repo.get_by_id_for_owner(zone_id, owner_id)
        if result is None:
            raise AppError(
                code="HOSTED_ZONE_NOT_FOUND",
                message="Hosted zone not found.",
                status_code=404,
            )
        zone, record_count = result
        updated = self._repo.update(
            zone,
            zone_type=payload.zone_type,
            comment=payload.comment,
        )
        return _to_response(updated, record_count)

    def delete_zone(self, *, owner_id: str, zone_id: str) -> None:
        result = self._repo.get_by_id_for_owner(zone_id, owner_id)
        if result is None:
            raise AppError(
                code="HOSTED_ZONE_NOT_FOUND",
                message="Hosted zone not found.",
                status_code=404,
            )
        zone, _record_count = result
        self._repo.delete(zone)
