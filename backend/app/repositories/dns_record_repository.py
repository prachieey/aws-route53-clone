from __future__ import annotations

import json

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dns_validation import DnsRecordType, RoutingPolicy
from app.core.domain import validate_values_json_payload
from app.db.models import DnsRecord, HostedZone
from app.schemas.dns_record import DnsRecordSortBy, SortOrder


def _escape_like(value: str) -> str:
    """Escape SQL LIKE wildcards so search terms match literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class DnsRecordRepository:
    """Data-access layer for Hosted-Zone-scoped DnsRecord persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def get_owned_zone(self, zone_id: str, owner_id: str) -> HostedZone | None:
        stmt = select(HostedZone).where(
            HostedZone.id == zone_id,
            HostedZone.owner_id == owner_id,
        )
        return self._db.scalar(stmt)

    def list_for_zone(
        self,
        hosted_zone_id: str,
        *,
        zone_normalized_name: str,
        search: str | None = None,
        record_type: DnsRecordType | None = None,
        sort_by: DnsRecordSortBy = "name",
        sort_order: SortOrder = "asc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[DnsRecord], int]:
        filters = [DnsRecord.hosted_zone_id == hosted_zone_id]

        if record_type is not None:
            filters.append(DnsRecord.record_type == record_type)

        cleaned_search = search.strip() if search else ""
        if cleaned_search:
            raw_lower = cleaned_search.lower()
            raw_pattern = f"%{_escape_like(raw_lower)}%"
            search_clauses = [
                DnsRecord.normalized_name.like(raw_pattern, escape="\\"),
                func.lower(DnsRecord.values_json).like(raw_pattern, escape="\\"),
                func.lower(DnsRecord.comment).like(raw_pattern, escape="\\"),
            ]
            if cleaned_search == "@":
                search_clauses.append(DnsRecord.normalized_name == zone_normalized_name)
            elif raw_lower.endswith("."):
                trimmed_domain = raw_lower.rstrip(".")
                if trimmed_domain:
                    trimmed_pattern = f"%{_escape_like(trimmed_domain)}%"
                    search_clauses.append(
                        DnsRecord.normalized_name.like(trimmed_pattern, escape="\\")
                    )
                    search_clauses.append(
                        func.lower(DnsRecord.values_json).like(trimmed_pattern, escape="\\")
                    )
            filters.append(or_(*search_clauses))

        count_stmt = select(func.count()).select_from(DnsRecord).where(*filters)
        total = int(self._db.scalar(count_stmt) or 0)
        if total == 0:
            return [], 0

        sort_columns = {
            "name": DnsRecord.normalized_name,
            "record_type": DnsRecord.record_type,
            "ttl": DnsRecord.ttl,
            "created_at": DnsRecord.created_at,
            "updated_at": DnsRecord.updated_at,
        }
        primary_col = sort_columns[sort_by]
        order_expr = primary_col.asc() if sort_order == "asc" else primary_col.desc()

        offset = (page - 1) * page_size
        stmt = (
            select(DnsRecord)
            .where(*filters)
            .order_by(order_expr, DnsRecord.record_type.asc(), DnsRecord.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        records = list(self._db.scalars(stmt).all())
        return records, total

    def get_by_id_in_zone(self, record_id: str, hosted_zone_id: str) -> DnsRecord | None:
        stmt = select(DnsRecord).where(
            DnsRecord.id == record_id,
            DnsRecord.hosted_zone_id == hosted_zone_id,
        )
        return self._db.scalar(stmt)

    def list_by_name_in_zone(
        self,
        hosted_zone_id: str,
        normalized_name: str,
        *,
        exclude_record_id: str | None = None,
    ) -> list[DnsRecord]:
        filters = [
            DnsRecord.hosted_zone_id == hosted_zone_id,
            DnsRecord.normalized_name == normalized_name,
        ]
        if exclude_record_id is not None:
            filters.append(DnsRecord.id != exclude_record_id)
        stmt = select(DnsRecord).where(*filters)
        return list(self._db.scalars(stmt).all())

    def create(
        self,
        *,
        hosted_zone_id: str,
        name: str,
        record_type: DnsRecordType,
        ttl: int,
        values: list[str],
        routing_policy: RoutingPolicy,
        comment: str,
    ) -> DnsRecord:
        encoded_values = validate_values_json_payload(json.dumps(values))
        record = DnsRecord(
            hosted_zone_id=hosted_zone_id,
            name=name,
            record_type=record_type,
            ttl=ttl,
            values_json=encoded_values,
            routing_policy=routing_policy,
            comment=comment,
        )
        self._db.add(record)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(record)
        return record

    def update(
        self,
        record: DnsRecord,
        *,
        name: str,
        record_type: DnsRecordType,
        ttl: int,
        values: list[str],
        routing_policy: RoutingPolicy,
        comment: str,
    ) -> DnsRecord:
        encoded_values = validate_values_json_payload(json.dumps(values))
        record.name = name
        record.record_type = record_type
        record.ttl = ttl
        record.values_json = encoded_values
        record.routing_policy = routing_policy
        record.comment = comment

        self._db.add(record)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(record)
        return record

    def delete(self, record: DnsRecord) -> None:
        self._db.delete(record)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
