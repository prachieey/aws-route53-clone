import { apiRequest } from "@/lib/api-client";
import type {
  HealthCheck,
  HealthCheckCreatePayload,
  HealthCheckSummary,
  HealthCheckUpdatePayload,
  ListHealthChecksParams,
  PaginatedResponse,
} from "./types";

function buildQuery(params: ListHealthChecksParams): string {
  const query = new URLSearchParams();
  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query.set("search", trimmedSearch);
  }
  if (params.status) {
    query.set("status", params.status);
  }
  if (params.protocol) {
    query.set("protocol", params.protocol);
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

export function getHealthChecksSummary(): Promise<HealthCheckSummary> {
  return apiRequest<HealthCheckSummary>("/health-checks/summary", {
    method: "GET",
  });
}

export function listHealthChecks(
  params: ListHealthChecksParams = {}
): Promise<PaginatedResponse<HealthCheck>> {
  return apiRequest<PaginatedResponse<HealthCheck>>(
    `/health-checks${buildQuery(params)}`,
    { method: "GET" }
  );
}

export function createHealthCheck(
  payload: HealthCheckCreatePayload
): Promise<HealthCheck> {
  return apiRequest<HealthCheck>("/health-checks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateHealthCheck(
  checkId: string,
  payload: HealthCheckUpdatePayload
): Promise<HealthCheck> {
  return apiRequest<HealthCheck>(
    `/health-checks/${encodeURIComponent(checkId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteHealthCheck(checkId: string): Promise<void> {
  return apiRequest<void>(`/health-checks/${encodeURIComponent(checkId)}`, {
    method: "DELETE",
  });
}
