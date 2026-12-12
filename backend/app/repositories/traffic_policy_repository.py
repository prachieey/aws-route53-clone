from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.models import TrafficPolicy
from app.schemas.traffic_policy import SortOrder, TrafficPolicyRoutingType, TrafficPolicySortBy


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class TrafficPolicyRepository:
    """Data-access layer for owner-scoped TrafficPolicy persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        routing_type: TrafficPolicyRoutingType | None = None,
        sort_by: TrafficPolicySortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[TrafficPolicy], int]:
        filters = [TrafficPolicy.owner_id == owner_id]

        if routing_type is not None:
            filters.append(TrafficPolicy.routing_type == routing_type)

        cleaned_search = search.strip() if search else ""
        if cleaned_search:
            pattern = f"%{_escape_like(cleaned_search.lower())}%"
            filters.append(
                or_(
                    func.lower(TrafficPolicy.name).like(pattern, escape="\\"),
                    func.lower(TrafficPolicy.comment).like(pattern, escape="\\"),
                    func.lower(TrafficPolicy.id).like(pattern, escape="\\"),
                )
            )

        count_stmt = select(func.count()).select_from(TrafficPolicy).where(*filters)
        total = int(self._db.scalar(count_stmt) or 0)
        if total == 0:
            return [], 0

        sort_columns = {
            "name": func.lower(TrafficPolicy.name),
            "routing_type": TrafficPolicy.routing_type,
            "version": TrafficPolicy.version,
            "created_at": TrafficPolicy.created_at,
            "updated_at": TrafficPolicy.updated_at,
        }
        primary_col = sort_columns[sort_by]
        order_expr = primary_col.asc() if sort_order == "asc" else primary_col.desc()

        offset = (page - 1) * page_size
        stmt = (
            select(TrafficPolicy)
            .where(*filters)
            .order_by(order_expr, TrafficPolicy.id.asc())
            .offset(offset)
            .limit(page_size)
        )
        items = list(self._db.scalars(stmt).all())
        return items, total

    def get_by_id_for_owner(self, policy_id: str, owner_id: str) -> TrafficPolicy | None:
        stmt = select(TrafficPolicy).where(
            TrafficPolicy.id == policy_id,
            TrafficPolicy.owner_id == owner_id,
        )
        return self._db.scalar(stmt)

    def create(
        self,
        *,
        owner_id: str,
        name: str,
        routing_type: TrafficPolicyRoutingType,
        comment: str,
        endpoints_json: str,
        associated_records_json: str,
    ) -> TrafficPolicy:
        policy = TrafficPolicy(
            owner_id=owner_id,
            name=name,
            routing_type=routing_type,
            version=1,
            comment=comment,
            endpoints_json=endpoints_json,
            associated_records_json=associated_records_json,
        )
        self._db.add(policy)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(policy)
        return policy

    def update(
        self,
        policy: TrafficPolicy,
        *,
        name: str | None = None,
        routing_type: TrafficPolicyRoutingType | None = None,
        comment: str | None = None,
        endpoints_json: str | None = None,
        associated_records_json: str | None = None,
        bump_version: bool = True,
    ) -> TrafficPolicy:
        if name is not None:
            policy.name = name
        if routing_type is not None:
            policy.routing_type = routing_type
        if comment is not None:
            policy.comment = comment
        if endpoints_json is not None:
            policy.endpoints_json = endpoints_json
        if associated_records_json is not None:
            policy.associated_records_json = associated_records_json
        if bump_version:
            policy.version += 1

        self._db.add(policy)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(policy)
        return policy

    def delete(self, policy: TrafficPolicy) -> None:
        self._db.delete(policy)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
