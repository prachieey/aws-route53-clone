import { apiRequest } from "@/lib/api-client";
import type {
  ListTrafficPoliciesParams,
  PaginatedResponse,
  TrafficPolicy,
  TrafficPolicyCreatePayload,
  TrafficPolicyUpdatePayload,
} from "./types";

function buildQuery(params: ListTrafficPoliciesParams): string {
  const query = new URLSearchParams();
  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query.set("search", trimmedSearch);
  }
  if (params.routing_type) {
    query.set("routing_type", params.routing_type);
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

export function listTrafficPolicies(
  params: ListTrafficPoliciesParams = {}
): Promise<PaginatedResponse<TrafficPolicy>> {
  return apiRequest<PaginatedResponse<TrafficPolicy>>(
    `/traffic-policies${buildQuery(params)}`,
    { method: "GET" }
  );
}

export function createTrafficPolicy(
  payload: TrafficPolicyCreatePayload
): Promise<TrafficPolicy> {
  return apiRequest<TrafficPolicy>("/traffic-policies", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTrafficPolicy(policyId: string): Promise<TrafficPolicy> {
  return apiRequest<TrafficPolicy>(
    `/traffic-policies/${encodeURIComponent(policyId)}`,
    { method: "GET" }
  );
}

export function updateTrafficPolicy(
  policyId: string,
  payload: TrafficPolicyUpdatePayload
): Promise<TrafficPolicy> {
  return apiRequest<TrafficPolicy>(
    `/traffic-policies/${encodeURIComponent(policyId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteTrafficPolicy(policyId: string): Promise<void> {
  return apiRequest<void>(
    `/traffic-policies/${encodeURIComponent(policyId)}`,
    { method: "DELETE" }
  );
}
