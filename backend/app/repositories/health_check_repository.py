from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.models import HealthCheck, utc_now
from app.schemas.health_check import (
    HealthCheckProtocol,
    HealthCheckSortBy,
    HealthCheckStatus,
    SortOrder,
)


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class HealthCheckRepository:
    """Data-access layer for owner-scoped HealthCheck persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def summary_for_owner(self, owner_id: str) -> dict[str, int]:
        stmt = (
            select(HealthCheck.status, func.count(HealthCheck.id))
            .where(HealthCheck.owner_id == owner_id)
            .group_by(HealthCheck.status)
        )
        counts = {"healthy": 0, "unhealthy": 0, "impaired": 0}
        for status_val, cnt in self._db.execute(stmt).all():
            if status_val in counts:
                counts[status_val] = int(cnt)
        counts["total"] = counts["healthy"] + counts["unhealthy"] + counts["impaired"]
        return counts

    def list_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        status: HealthCheckStatus | None = None,
        protocol: HealthCheckProtocol | None = None,
        sort_by: HealthCheckSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[HealthCheck], int]:
        filters = [HealthCheck.owner_id == owner_id]

        if status is not None:
            filters.append(HealthCheck.status == status)
        if protocol is not None:
            filters.append(HealthCheck.protocol == protocol)

        cleaned_search = search.strip() if search else ""
        if cleaned_search:
            pattern = f"%{_escape_like(cleaned_search.lower())}%"
            filters.append(
                or_(
                    func.lower(HealthCheck.name).like(pattern, escape="\\"),
                    func.lower(HealthCheck.endpoint).like(pattern, escape="\\"),
                    func.lower(HealthCheck.comment).like(pattern, escape="\\"),
                    func.lower(HealthCheck.id).like(pattern, escape="\\"),
                )
            )

        count_stmt = select(func.count()).select_from(HealthCheck).where(*filters)
        total = int(self._db.scalar(count_stmt) or 0)
        if total == 0:
            return [], 0

        sort_columns = {
            "name": func.lower(HealthCheck.name),
            "protocol": HealthCheck.protocol,
            "status": HealthCheck.status,
            "interval_seconds": HealthCheck.interval_seconds,
            "created_at": HealthCheck.created_at,
            "updated_at": HealthCheck.updated_at,
        }
        primary_col = sort_columns[sort_by]
        order_expr = primary_col.asc() if sort_order == "asc" else primary_col.desc()

        offset = (page - 1) * page_size
        stmt = (
            select(HealthCheck)
            .where(*filters)
            .order_by(order_expr, HealthCheck.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        return list(self._db.scalars(stmt).all()), total

    def get_by_id_for_owner(self, check_id: str, owner_id: str) -> HealthCheck | None:
        stmt = select(HealthCheck).where(
            HealthCheck.id == check_id,
            HealthCheck.owner_id == owner_id,
        )
        return self._db.scalar(stmt)

    def create(
        self,
        *,
        owner_id: str,
        name: str,
        protocol: HealthCheckProtocol,
        endpoint: str,
        port: int,
        path: str,
        interval_seconds: int,
        failure_threshold: int,
        status: HealthCheckStatus,
        comment: str,
    ) -> HealthCheck:
        hc = HealthCheck(
            owner_id=owner_id,
            name=name,
            protocol=protocol,
            endpoint=endpoint,
            port=port,
            path="" if protocol == "TCP" else (path or "/"),
            interval_seconds=interval_seconds,
            failure_threshold=failure_threshold,
            status=status,
            last_checked_at=utc_now(),
            comment=comment,
        )
        self._db.add(hc)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(hc)
        return hc

    def update(
        self,
        hc: HealthCheck,
        *,
        name: str | None = None,
        protocol: HealthCheckProtocol | None = None,
        endpoint: str | None = None,
        port: int | None = None,
        path: str | None = None,
        interval_seconds: int | None = None,
        failure_threshold: int | None = None,
        status: HealthCheckStatus | None = None,
        comment: str | None = None,
    ) -> HealthCheck:
        if name is not None:
            hc.name = name
        if protocol is not None:
            hc.protocol = protocol
        if endpoint is not None:
            hc.endpoint = endpoint
        if port is not None:
            hc.port = port
        if path is not None:
            hc.path = "" if hc.protocol == "TCP" else path
        if interval_seconds is not None:
            hc.interval_seconds = interval_seconds
        if failure_threshold is not None:
            hc.failure_threshold = failure_threshold
        if status is not None:
            hc.status = status
            hc.last_checked_at = utc_now()
        if comment is not None:
            hc.comment = comment

        self._db.add(hc)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(hc)
        return hc

    def delete(self, hc: HealthCheck) -> None:
        self._db.delete(hc)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
