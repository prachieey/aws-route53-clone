import { apiRequest } from "@/lib/api-client";
import type {
  DnsProfile,
  ListProfilesParams,
  PaginatedResponse,
  ProfileAssociation,
  ProfileAssociationCreatePayload,
  ProfileCreatePayload,
  ProfileUpdatePayload,
} from "./types";

function buildQuery(params: ListProfilesParams): string {
  const query = new URLSearchParams();
  if (params.search?.trim()) {
    query.set("search", params.search.trim());
  }
  if (params.status) {
    query.set("status", params.status);
  }
  if (params.sort_by) {
    query.set("sort_by", params.sort_by);
  }
  if (params.sort_order) {
    query.set("sort_order", params.sort_order);
  }
  if (params.page !== undefined) {
    query.set("page", String(params.page));
  }
  if (params.page_size !== undefined) {
    query.set("page_size", String(params.page_size));
  }
  const s = query.toString();
  return s ? `?${s}` : "";
}

export function listProfiles(
  params: ListProfilesParams = {}
): Promise<PaginatedResponse<DnsProfile>> {
  return apiRequest<PaginatedResponse<DnsProfile>>(
    `/profiles${buildQuery(params)}`,
    { method: "GET" }
  );
}

export function getProfile(profileId: string): Promise<DnsProfile> {
  return apiRequest<DnsProfile>(
    `/profiles/${encodeURIComponent(profileId)}`,
    { method: "GET" }
  );
}

export function createProfile(
  payload: ProfileCreatePayload
): Promise<DnsProfile> {
  return apiRequest<DnsProfile>("/profiles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateProfile(
  profileId: string,
  payload: ProfileUpdatePayload
): Promise<DnsProfile> {
  return apiRequest<DnsProfile>(
    `/profiles/${encodeURIComponent(profileId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteProfile(profileId: string): Promise<void> {
  return apiRequest<void>(`/profiles/${encodeURIComponent(profileId)}`, {
    method: "DELETE",
  });
}

export function addProfileAssociation(
  profileId: string,
  payload: ProfileAssociationCreatePayload
): Promise<ProfileAssociation> {
  return apiRequest<ProfileAssociation>(
    `/profiles/${encodeURIComponent(profileId)}/associations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function removeProfileAssociation(
  profileId: string,
  associationId: string
): Promise<void> {
  return apiRequest<void>(
    `/profiles/${encodeURIComponent(profileId)}/associations/${encodeURIComponent(associationId)}`,
    { method: "DELETE" }
  );
}
