from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.models import ResolverEndpoint, ResolverRule
from app.schemas.resolver import (
    ResolverDirection,
    ResolverEndpointSortBy,
    ResolverEndpointStatus,
    ResolverRuleSortBy,
    ResolverRuleStatus,
    ResolverRuleType,
    SortOrder,
)


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class ResolverRepository:
    """Data-access layer for owner-scoped ResolverEndpoint and ResolverRule persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_endpoints_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        direction: ResolverDirection | None = None,
        sort_by: ResolverEndpointSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[ResolverEndpoint], int]:
        filters = [ResolverEndpoint.owner_id == owner_id]
        if direction is not None:
            filters.append(ResolverEndpoint.direction == direction)

        cleaned = search.strip() if search else ""
        if cleaned:
            pattern = f"%{_escape_like(cleaned.lower())}%"
            filters.append(
                or_(
                    func.lower(ResolverEndpoint.name).like(pattern, escape="\\"),
                    func.lower(ResolverEndpoint.vpc_id).like(pattern, escape="\\"),
                    func.lower(ResolverEndpoint.id).like(pattern, escape="\\"),
                )
            )

        total = int(
            self._db.scalar(select(func.count()).select_from(ResolverEndpoint).where(*filters)) or 0
        )
        if total == 0:
            return [], 0

        sort_cols = {
            "name": func.lower(ResolverEndpoint.name),
            "direction": ResolverEndpoint.direction,
            "vpc_id": ResolverEndpoint.vpc_id,
            "status": ResolverEndpoint.status,
            "created_at": ResolverEndpoint.created_at,
        }
        col = sort_cols[sort_by]
        order_expr = col.asc() if sort_order == "asc" else col.desc()
        stmt = (
            select(ResolverEndpoint)
            .where(*filters)
            .order_by(order_expr, ResolverEndpoint.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self._db.scalars(stmt).all()), total

    def get_endpoint_for_owner(self, endpoint_id: str, owner_id: str) -> ResolverEndpoint | None:
        return self._db.scalar(
            select(ResolverEndpoint).where(
                ResolverEndpoint.id == endpoint_id,
                ResolverEndpoint.owner_id == owner_id,
            )
        )

    def create_endpoint(
        self,
        *,
        owner_id: str,
        name: str,
        direction: ResolverDirection,
        vpc_id: str,
        ip_addresses_json: str,
        status: ResolverEndpointStatus,
        comment: str,
    ) -> ResolverEndpoint:
        ep = ResolverEndpoint(
            owner_id=owner_id,
            name=name,
            direction=direction,
            vpc_id=vpc_id,
            ip_addresses_json=ip_addresses_json,
            status=status,
            comment=comment,
        )
        self._db.add(ep)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(ep)
        return ep

    def update_endpoint(
        self,
        ep: ResolverEndpoint,
        *,
        name: str | None = None,
        direction: ResolverDirection | None = None,
        vpc_id: str | None = None,
        ip_addresses_json: str | None = None,
        status: ResolverEndpointStatus | None = None,
        comment: str | None = None,
    ) -> ResolverEndpoint:
        if name is not None:
            ep.name = name
        if direction is not None:
            ep.direction = direction
        if vpc_id is not None:
            ep.vpc_id = vpc_id
        if ip_addresses_json is not None:
            ep.ip_addresses_json = ip_addresses_json
        if status is not None:
            ep.status = status
        if comment is not None:
            ep.comment = comment

        self._db.add(ep)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(ep)
        return ep

    def delete_endpoint(self, ep: ResolverEndpoint) -> None:
        self._db.delete(ep)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise

    def list_rules_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        rule_type: ResolverRuleType | None = None,
        sort_by: ResolverRuleSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[ResolverRule], int]:
        filters = [ResolverRule.owner_id == owner_id]
        if rule_type is not None:
            filters.append(ResolverRule.rule_type == rule_type)

        cleaned = search.strip() if search else ""
        if cleaned:
            pattern = f"%{_escape_like(cleaned.lower())}%"
            filters.append(
                or_(
                    func.lower(ResolverRule.name).like(pattern, escape="\\"),
                    func.lower(ResolverRule.domain_name).like(pattern, escape="\\"),
                    func.lower(ResolverRule.id).like(pattern, escape="\\"),
                )
            )

        total = int(
            self._db.scalar(select(func.count()).select_from(ResolverRule).where(*filters)) or 0
        )
        if total == 0:
            return [], 0

        sort_cols = {
            "name": func.lower(ResolverRule.name),
            "domain_name": func.lower(ResolverRule.domain_name),
            "rule_type": ResolverRule.rule_type,
            "status": ResolverRule.status,
            "created_at": ResolverRule.created_at,
        }
        col = sort_cols[sort_by]
        order_expr = col.asc() if sort_order == "asc" else col.desc()
        stmt = (
            select(ResolverRule)
            .where(*filters)
            .order_by(order_expr, ResolverRule.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self._db.scalars(stmt).all()), total

    def get_rule_for_owner(self, rule_id: str, owner_id: str) -> ResolverRule | None:
        return self._db.scalar(
            select(ResolverRule).where(
                ResolverRule.id == rule_id,
                ResolverRule.owner_id == owner_id,
            )
        )

    def create_rule(
        self,
        *,
        owner_id: str,
        name: str,
        domain_name: str,
        rule_type: ResolverRuleType,
        resolver_endpoint_id: str | None,
        target_ips_json: str,
        associated_vpcs_json: str,
        status: ResolverRuleStatus,
        comment: str,
    ) -> ResolverRule:
        rule = ResolverRule(
            owner_id=owner_id,
            name=name,
            domain_name=domain_name,
            rule_type=rule_type,
            resolver_endpoint_id=resolver_endpoint_id,
            target_ips_json=target_ips_json,
            associated_vpcs_json=associated_vpcs_json,
            status=status,
            comment=comment,
        )
        self._db.add(rule)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(rule)
        return rule

    def update_rule(
        self,
        rule: ResolverRule,
        *,
        name: str | None = None,
        domain_name: str | None = None,
        rule_type: ResolverRuleType | None = None,
        resolver_endpoint_id: str | None = None,
        update_endpoint_id: bool = False,
        target_ips_json: str | None = None,
        associated_vpcs_json: str | None = None,
        status: ResolverRuleStatus | None = None,
        comment: str | None = None,
    ) -> ResolverRule:
        if name is not None:
            rule.name = name
        if domain_name is not None:
            rule.domain_name = domain_name
        if rule_type is not None:
            rule.rule_type = rule_type
        if update_endpoint_id:
            rule.resolver_endpoint_id = resolver_endpoint_id
        if target_ips_json is not None:
            rule.target_ips_json = target_ips_json
        if associated_vpcs_json is not None:
            rule.associated_vpcs_json = associated_vpcs_json
        if status is not None:
            rule.status = status
        if comment is not None:
            rule.comment = comment

        self._db.add(rule)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(rule)
        return rule

    def delete_rule(self, rule: ResolverRule) -> None:
        self._db.delete(rule)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
