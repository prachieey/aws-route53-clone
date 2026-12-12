from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.db.models import User
from app.schemas.common import PaginatedResponse
from app.schemas.profile import (
    ProfileAssociationCreateRequest,
    ProfileAssociationResponse,
    ProfileCreateRequest,
    ProfileResponse,
    ProfileSortBy,
    ProfileStatus,
    ProfileUpdateRequest,
    SortOrder,
)
from app.services.profile_service import ProfileService

router = APIRouter(prefix="/profiles", tags=["Profiles"])


@router.get(
    "",
    response_model=PaginatedResponse[ProfileResponse],
    summary="List simulated Route 53 DNS profiles",
)
def list_profiles(
    search: Optional[str] = Query(default=None, max_length=255),  # noqa: UP007
    profile_status: Optional[ProfileStatus] = Query(default=None, alias="status"),  # noqa: UP007
    sort_by: ProfileSortBy = Query(default="created_at"),
    sort_order: SortOrder = Query(default="desc"),
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ProfileResponse]:
    return ProfileService(db).list_profiles(
        owner_id=current_user.id,
        search=search,
        status=profile_status,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=ProfileResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a simulated DNS profile",
)
def create_profile(
    payload: ProfileCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    return ProfileService(db).create_profile(owner_id=current_user.id, payload=payload)


@router.get(
    "/{profile_id}",
    response_model=ProfileResponse,
    summary="Get a simulated DNS profile and its associations",
)
def get_profile(
    profile_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    return ProfileService(db).get_profile(owner_id=current_user.id, profile_id=profile_id)


@router.patch(
    "/{profile_id}",
    response_model=ProfileResponse,
    summary="Update a simulated DNS profile",
)
def update_profile(
    profile_id: str,
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileResponse:
    return ProfileService(db).update_profile(
        owner_id=current_user.id,
        profile_id=profile_id,
        payload=payload,
    )


@router.delete(
    "/{profile_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a simulated DNS profile",
)
def delete_profile(
    profile_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    ProfileService(db).delete_profile(owner_id=current_user.id, profile_id=profile_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{profile_id}/associations",
    response_model=ProfileAssociationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Associate a simulated resource with a DNS profile",
)
def add_profile_association(
    profile_id: str,
    payload: ProfileAssociationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileAssociationResponse:
    return ProfileService(db).add_association(
        owner_id=current_user.id,
        profile_id=profile_id,
        payload=payload,
    )


@router.delete(
    "/{profile_id}/associations/{association_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a resource association from a DNS profile",
)
def remove_profile_association(
    profile_id: str,
    association_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    ProfileService(db).remove_association(
        owner_id=current_user.id,
        profile_id=profile_id,
        association_id=association_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
