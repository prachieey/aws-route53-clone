from __future__ import annotations

import json

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.domain import generate_hosted_zone_nameservers
from app.db.models import DnsRecord, HostedZone, generate_hosted_zone_id
from app.schemas.hosted_zone import HostedZoneSortBy, HostedZoneType, SortOrder


def _escape_like(value: str) -> str:
    """Escape SQL LIKE wildcards so search terms match literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class HostedZoneRepository:
    """Data-access layer for owner-scoped HostedZone persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        zone_type: HostedZoneType | None = None,
        sort_by: HostedZoneSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[tuple[HostedZone, int]], int]:
        filters = [HostedZone.owner_id == owner_id]

        if zone_type is not None:
            filters.append(HostedZone.zone_type == zone_type)

        cleaned_search = search.strip() if search else ""
        if cleaned_search:
            pattern = f"%{_escape_like(cleaned_search.lower())}%"
            filters.append(
                or_(
                    HostedZone.normalized_name.like(pattern, escape="\\"),
                    func.lower(HostedZone.comment).like(pattern, escape="\\"),
                    func.lower(HostedZone.id).like(pattern, escape="\\"),
                )
            )

        count_stmt = select(func.count()).select_from(HostedZone).where(*filters)
        total = int(self._db.scalar(count_stmt) or 0)
        if total == 0:
            return [], 0

        record_count_expr = func.count(DnsRecord.id).label("record_count")
        sort_columns = {
            "name": HostedZone.normalized_name,
            "zone_type": HostedZone.zone_type,
            "record_count": record_count_expr,
            "created_at": HostedZone.created_at,
            "updated_at": HostedZone.updated_at,
        }
        primary_sort_col = sort_columns[sort_by]
        order_expr = primary_sort_col.asc() if sort_order == "asc" else primary_sort_col.desc()

        offset = (page - 1) * page_size
        stmt = (
            select(HostedZone, record_count_expr)
            .outerjoin(DnsRecord, DnsRecord.hosted_zone_id == HostedZone.id)
            .where(*filters)
            .group_by(HostedZone.id)
            .order_by(order_expr, HostedZone.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        rows = self._db.execute(stmt).all()
        return [(row[0], int(row[1])) for row in rows], total

    def get_by_id_for_owner(
        self,
        zone_id: str,
        owner_id: str,
    ) -> tuple[HostedZone, int] | None:
        record_count_expr = func.count(DnsRecord.id).label("record_count")
        stmt = (
            select(HostedZone, record_count_expr)
            .outerjoin(DnsRecord, DnsRecord.hosted_zone_id == HostedZone.id)
            .where(HostedZone.id == zone_id, HostedZone.owner_id == owner_id)
            .group_by(HostedZone.id)
        )
        row = self._db.execute(stmt).one_or_none()
        if row is None:
            return None
        return row[0], int(row[1])

    def create(
        self,
        *,
        owner_id: str,
        name: str,
        zone_type: HostedZoneType,
        comment: str,
    ) -> HostedZone:
        zone_id = generate_hosted_zone_id()
        zone = HostedZone(
            id=zone_id,
            owner_id=owner_id,
            name=name,
            zone_type=zone_type,
            comment=comment,
            nameservers_json=json.dumps(generate_hosted_zone_nameservers(zone_id)),
        )
        self._db.add(zone)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(zone)
        return zone

    def update(
        self,
        zone: HostedZone,
        *,
        zone_type: HostedZoneType | None = None,
        comment: str | None = None,
    ) -> HostedZone:
        if zone_type is not None:
            zone.zone_type = zone_type
        if comment is not None:
            zone.comment = comment

        self._db.add(zone)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(zone)
        return zone

    def delete(self, zone: HostedZone) -> None:
        self._db.delete(zone)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
