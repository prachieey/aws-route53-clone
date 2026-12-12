from __future__ import annotations

import math
from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.db.models import DnsProfile, DnsProfileAssociation
from app.repositories.profile_repository import ProfileRepository
from app.schemas.common import PaginatedResponse
from app.schemas.profile import (
    ProfileAssociationCreateRequest,
    ProfileAssociationResponse,
    ProfileCreateRequest,
    ProfileResourceType,
    ProfileResponse,
    ProfileSortBy,
    ProfileStatus,
    ProfileUpdateRequest,
    SortOrder,
)


def _assoc_to_response(assoc: DnsProfileAssociation) -> ProfileAssociationResponse:
    return ProfileAssociationResponse(
        id=assoc.id,
        profile_id=assoc.profile_id,
        resource_type=cast(ProfileResourceType, assoc.resource_type),
        resource_id=assoc.resource_id,
        resource_name=assoc.resource_name,
        created_at=assoc.created_at,
    )


def _to_response(profile: DnsProfile) -> ProfileResponse:
    assocs = [_assoc_to_response(item) for item in (profile.associations or [])]
    return ProfileResponse(
        id=profile.id,
        owner_id=profile.owner_id,
        name=profile.name,
        status=cast(ProfileStatus, profile.status),
        comment=profile.comment,
        association_count=len(assocs),
        associations=assocs,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


class ProfileService:
    """Business logic for simulated Route 53 DNS Profiles and resource associations."""

    def __init__(self, db: Session) -> None:
        self._repo = ProfileRepository(db)

    def list_profiles(
        self,
        *,
        owner_id: str,
        search: str | None = None,
        status: ProfileStatus | None = None,
        sort_by: ProfileSortBy = "created_at",
        sort_order: SortOrder = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[ProfileResponse]:
        rows, total = self._repo.list_for_owner(
            owner_id,
            search=search,
            status=status,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        return PaginatedResponse[ProfileResponse](
            items=[_to_response(item) for item in rows],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def get_profile(self, *, owner_id: str, profile_id: str) -> ProfileResponse:
        profile = self._repo.get_by_id_for_owner(profile_id, owner_id)
        if profile is None:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Profile not found.",
                status_code=404,
            )
        return _to_response(profile)

    def create_profile(
        self,
        *,
        owner_id: str,
        payload: ProfileCreateRequest,
    ) -> ProfileResponse:
        try:
            profile = self._repo.create(
                owner_id=owner_id,
                name=payload.name,
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="PROFILE_ALREADY_EXISTS",
                message="A profile with this name already exists.",
                status_code=409,
            ) from exc
        reloaded = self._repo.get_by_id_for_owner(profile.id, owner_id)
        return _to_response(reloaded or profile)

    def update_profile(
        self,
        *,
        owner_id: str,
        profile_id: str,
        payload: ProfileUpdateRequest,
    ) -> ProfileResponse:
        profile = self._repo.get_by_id_for_owner(profile_id, owner_id)
        if profile is None:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Profile not found.",
                status_code=404,
            )
        try:
            updated = self._repo.update(
                profile,
                name=payload.name,
                status=payload.status,
                comment=payload.comment,
            )
        except IntegrityError as exc:
            raise AppError(
                code="PROFILE_ALREADY_EXISTS",
                message="A profile with this name already exists.",
                status_code=409,
            ) from exc
        reloaded = self._repo.get_by_id_for_owner(updated.id, owner_id)
        return _to_response(reloaded or updated)

    def delete_profile(self, *, owner_id: str, profile_id: str) -> None:
        profile = self._repo.get_by_id_for_owner(profile_id, owner_id)
        if profile is None:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Profile not found.",
                status_code=404,
            )
        self._repo.delete(profile)

    def add_association(
        self,
        *,
        owner_id: str,
        profile_id: str,
        payload: ProfileAssociationCreateRequest,
    ) -> ProfileAssociationResponse:
        profile = self._repo.get_by_id_for_owner(profile_id, owner_id)
        if profile is None:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Profile not found.",
                status_code=404,
            )
        try:
            assoc = self._repo.add_association(
                profile_id=profile.id,
                resource_type=payload.resource_type,
                resource_id=payload.resource_id,
                resource_name=payload.resource_name,
            )
        except IntegrityError as exc:
            raise AppError(
                code="PROFILE_ASSOCIATION_ALREADY_EXISTS",
                message="This resource is already associated with the profile.",
                status_code=409,
            ) from exc
        return _assoc_to_response(assoc)

    def remove_association(
        self,
        *,
        owner_id: str,
        profile_id: str,
        association_id: str,
    ) -> None:
        profile = self._repo.get_by_id_for_owner(profile_id, owner_id)
        if profile is None:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Profile not found.",
                status_code=404,
            )
        assoc = self._repo.get_association(
            profile_id=profile.id,
            association_id=association_id,
        )
        if assoc is None:
            raise AppError(
                code="PROFILE_ASSOCIATION_NOT_FOUND",
                message="Association not found.",
                status_code=404,
            )
        self._repo.delete_association(assoc)
