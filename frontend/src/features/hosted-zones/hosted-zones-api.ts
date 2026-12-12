import { apiRequest } from "@/lib/api-client";
import type {
  CreateHostedZonePayload,
  HostedZone,
  ListHostedZonesParams,
  PaginatedResponse,
  UpdateHostedZonePayload,
} from "./types";

function buildListQuery(params: ListHostedZonesParams): string {
  const query = new URLSearchParams();

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query.set("search", trimmedSearch);
  }
  if (params.zone_type) {
    query.set("zone_type", params.zone_type);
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

  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export async function listHostedZones(
  params: ListHostedZonesParams = {}
): Promise<PaginatedResponse<HostedZone>> {
  return apiRequest<PaginatedResponse<HostedZone>>(
    `/hosted-zones${buildListQuery(params)}`,
    { method: "GET" }
  );
}

export async function createHostedZone(
  payload: CreateHostedZonePayload
): Promise<HostedZone> {
  return apiRequest<HostedZone>("/hosted-zones", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getHostedZone(zoneId: string): Promise<HostedZone> {
  return apiRequest<HostedZone>(
    `/hosted-zones/${encodeURIComponent(zoneId)}`,
    { method: "GET" }
  );
}

export async function updateHostedZone(
  zoneId: string,
  payload: UpdateHostedZonePayload
): Promise<HostedZone> {
  const body: UpdateHostedZonePayload = {};
  if (payload.zone_type !== undefined) {
    body.zone_type = payload.zone_type;
  }
  if (payload.comment !== undefined) {
    body.comment = payload.comment;
  }

  if (Object.keys(body).length === 0) {
    throw new Error(
      "At least one editable field ('zone_type' or 'comment') must be provided."
    );
  }

  return apiRequest<HostedZone>(
    `/hosted-zones/${encodeURIComponent(zoneId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    }
  );
}

export async function deleteHostedZone(zoneId: string): Promise<void> {
  return apiRequest<void>(`/hosted-zones/${encodeURIComponent(zoneId)}`, {
    method: "DELETE",
  });
}
