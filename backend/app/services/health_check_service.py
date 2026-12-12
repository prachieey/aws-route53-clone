from __future__ import annotations

import math
from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.models import HealthCheck
from app.repositories.health_check_repository import HealthCheckRepository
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


def _to_response(hc: HealthCheck) -> HealthCheckResponse:
    return HealthCheckResponse(
        id=hc.id,
        owner_id=hc.owner_id,
        name=hc.name,
        protocol=cast(HealthCheckProtocol, hc.protocol),
        endpoint=hc.endpoint,
        port=hc.port,
        path=hc.path,
        interval_seconds=hc.interval_seconds,
        failure_threshold=hc.failure_threshold,
        status=cast(HealthCheckStatus, hc.status),
        last_checked_at=hc.last_checked_at,
        comment=hc.comment,
        created_at=hc.created_at,
        updated_at=hc.updated_at,
    )


class HealthCheckService:
    """Business logic for simulated Route 53 Health Checks."""

    def __init__(self, db: Session) -> None:
        self._repo = HealthCheckRepository(db)

    def get_summary(self, *, owner_id: str) -> HealthCheckSummaryResponse:
        counts = self._repo.summary_for_owner(owner_id)
        return HealthCheckSummaryResponse(
            total=counts["total"],
            healthy=counts["healthy"],
            unhealthy=counts["unhealthy"],
            impaired=counts["impaired"],
        )

    def list_health_checks(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        status: HealthCheckStatus | None = None,
        protocol: HealthCheckProtocol | None = None,
        sort_by: HealthCheckSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[HealthCheckResponse]:
        rows, total = self._repo.list_for_owner(
            owner_id,
            search=search,
            status=status,
            protocol=protocol,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[HealthCheckResponse](
            items=[_to_response(item) for item in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_health_check(self, *, owner_id: str, check_id: str) -> HealthCheckResponse:
        hc = self._repo.get_by_id_for_owner(check_id, owner_id)
        if hc is None:
            raise AppError(
                code="HEALTH_CHECK_NOT_FOUND",
                message="Health check not found.",
                status_code=404,
            )
        return _to_response(hc)

    def create_health_check(
        self,
        *,
        owner_id: str,
        payload: HealthCheckCreateRequest,
    ) -> HealthCheckResponse:
        try:
            hc = self._repo.create(
                owner_id=owner_id,
                name=payload.name,
                protocol=payload.protocol,
                endpoint=payload.endpoint,
                port=payload.port,
                path=payload.path,
                interval_seconds=payload.interval_seconds,
                failure_threshold=payload.failure_threshold,
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="HEALTH_CHECK_ALREADY_EXISTS",
                message="A health check with this name already exists.",
                status_code=409,
            ) from exc
        return _to_response(hc)

    def update_health_check(
        self,
        *,
        owner_id: str,
        check_id: str,
        payload: HealthCheckUpdateRequest,
    ) -> HealthCheckResponse:
        hc = self._repo.get_by_id_for_owner(check_id, owner_id)
        if hc is None:
            raise AppError(
                code="HEALTH_CHECK_NOT_FOUND",
                message="Health check not found.",
                status_code=404,
            )
        try:
            updated = self._repo.update(
                hc,
                name=payload.name,
                protocol=payload.protocol,
                endpoint=payload.endpoint,
                port=payload.port,
                path=payload.path,
                interval_seconds=payload.interval_seconds,
                failure_threshold=payload.failure_threshold,
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="HEALTH_CHECK_ALREADY_EXISTS",
                message="A health check with this name already exists.",
                status_code=409,
            ) from exc
        return _to_response(updated)

    def delete_health_check(self, *, owner_id: str, check_id: str) -> None:
        hc = self._repo.get_by_id_for_owner(check_id, owner_id)
        if hc is None:
            raise AppError(
                code="HEALTH_CHECK_NOT_FOUND",
                message="Health check not found.",
                status_code=404,
            )
        self._repo.delete(hc)
