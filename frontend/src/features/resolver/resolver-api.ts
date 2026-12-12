import { apiRequest } from "@/lib/api-client";
import type {
  ListEndpointsParams,
  ListRulesParams,
  PaginatedResponse,
  ResolverEndpoint,
  ResolverEndpointPayload,
  ResolverRule,
  ResolverRulePayload,
} from "./types";

function buildQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== "") {
      query.set(key, String(value).trim());
    }
  }
  const s = query.toString();
  return s ? `?${s}` : "";
}

export function listResolverEndpoints(
  params: ListEndpointsParams = {}
): Promise<PaginatedResponse<ResolverEndpoint>> {
  return apiRequest<PaginatedResponse<ResolverEndpoint>>(
    `/resolver/endpoints${buildQuery({ ...params })}`,
    { method: "GET" }
  );
}

export function createResolverEndpoint(
  payload: ResolverEndpointPayload
): Promise<ResolverEndpoint> {
  return apiRequest<ResolverEndpoint>("/resolver/endpoints", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateResolverEndpoint(
  id: string,
  payload: Partial<ResolverEndpointPayload>
): Promise<ResolverEndpoint> {
  return apiRequest<ResolverEndpoint>(
    `/resolver/endpoints/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteResolverEndpoint(id: string): Promise<void> {
  return apiRequest<void>(`/resolver/endpoints/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function listResolverRules(
  params: ListRulesParams = {}
): Promise<PaginatedResponse<ResolverRule>> {
  return apiRequest<PaginatedResponse<ResolverRule>>(
    `/resolver/rules${buildQuery({ ...params })}`,
    { method: "GET" }
  );
}

export function createResolverRule(
  payload: ResolverRulePayload
): Promise<ResolverRule> {
  return apiRequest<ResolverRule>("/resolver/rules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateResolverRule(
  id: string,
  payload: Partial<ResolverRulePayload>
): Promise<ResolverRule> {
  return apiRequest<ResolverRule>(
    `/resolver/rules/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteResolverRule(id: string): Promise<void> {
  return apiRequest<void>(`/resolver/rules/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
