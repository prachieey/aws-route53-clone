from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.db.models import DnsProfile, DnsProfileAssociation
from app.schemas.profile import (
    ProfileResourceType,
    ProfileSortBy,
    ProfileStatus,
    SortOrder,
)


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class ProfileRepository:
    """Data-access layer for owner-scoped DnsProfile and DnsProfileAssociation persistence."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def list_for_owner(
        self,
        owner_id: str,
        *,
        search: str | None = None,
        status: ProfileStatus | None = None,
        sort_by: ProfileSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[DnsProfile], int]:
        filters = [DnsProfile.owner_id == owner_id]
        if status is not None:
            filters.append(DnsProfile.status == status)

        cleaned = search.strip() if search else ""
        if cleaned:
            pattern = f"%{_escape_like(cleaned.lower())}%"
            filters.append(
                or_(
                    func.lower(DnsProfile.name).like(pattern, escape="\\"),
                    func.lower(DnsProfile.comment).like(pattern, escape="\\"),
                    func.lower(DnsProfile.id).like(pattern, escape="\\"),
                )
            )

        total = int(
            self._db.scalar(select(func.count()).select_from(DnsProfile).where(*filters)) or 0
        )
        if total == 0:
            return [], 0

        sort_cols = {
            "name": func.lower(DnsProfile.name),
            "status": DnsProfile.status,
            "created_at": DnsProfile.created_at,
            "updated_at": DnsProfile.updated_at,
        }
        col = sort_cols[sort_by]
        order_expr = col.asc() if sort_order == "asc" else col.desc()
        stmt = (
            select(DnsProfile)
            .options(selectinload(DnsProfile.associations))
            .where(*filters)
            .order_by(order_expr, DnsProfile.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self._db.scalars(stmt).all()), total

    def get_by_id_for_owner(self, profile_id: str, owner_id: str) -> DnsProfile | None:
        stmt = (
            select(DnsProfile)
            .options(selectinload(DnsProfile.associations))
            .where(DnsProfile.id == profile_id, DnsProfile.owner_id == owner_id)
        )
        return self._db.scalar(stmt)

    def create(
        self,
        *,
        owner_id: str,
        name: str,
        status: ProfileStatus,
        comment: str,
    ) -> DnsProfile:
        profile = DnsProfile(
            owner_id=owner_id,
            name=name,
            status=status,
            comment=comment,
        )
        self._db.add(profile)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(profile)
        return profile

    def update(
        self,
        profile: DnsProfile,
        *,
        name: str | None = None,
        status: ProfileStatus | None = None,
        comment: str | None = None,
    ) -> DnsProfile:
        if name is not None:
            profile.name = name
        if status is not None:
            profile.status = status
        if comment is not None:
            profile.comment = comment

        self._db.add(profile)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(profile)
        return profile

    def delete(self, profile: DnsProfile) -> None:
        self._db.delete(profile)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise

    def add_association(
        self,
        *,
        profile_id: str,
        resource_type: ProfileResourceType,
        resource_id: str,
        resource_name: str,
    ) -> DnsProfileAssociation:
        assoc = DnsProfileAssociation(
            profile_id=profile_id,
            resource_type=resource_type,
            resource_id=resource_id,
            resource_name=resource_name or resource_id,
        )
        self._db.add(assoc)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
        self._db.refresh(assoc)
        return assoc

    def get_association(
        self,
        *,
        profile_id: str,
        association_id: str,
    ) -> DnsProfileAssociation | None:
        return self._db.scalar(
            select(DnsProfileAssociation).where(
                DnsProfileAssociation.id == association_id,
                DnsProfileAssociation.profile_id == profile_id,
            )
        )

    def delete_association(self, assoc: DnsProfileAssociation) -> None:
        self._db.delete(assoc)
        try:
            self._db.commit()
        except SQLAlchemyError:
            self._db.rollback()
            raise
