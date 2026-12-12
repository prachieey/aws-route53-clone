export type ResolverDirection = "INBOUND" | "OUTBOUND";
export type ResolverEndpointStatus = "OPERATIONAL" | "CREATING" | "ACTION_NEEDED";
export type ResolverRuleType = "FORWARD" | "SYSTEM" | "RECURSIVE";
export type ResolverRuleStatus = "COMPLETE" | "FAILED";
export type ResolverEndpointSortBy =
  | "name"
  | "direction"
  | "vpc_id"
  | "status"
  | "created_at";
export type ResolverRuleSortBy =
  | "name"
  | "domain_name"
  | "rule_type"
  | "status"
  | "created_at";
export type SortOrder = "asc" | "desc";

export interface ResolverEndpoint {
  id: string;
  owner_id: string;
  name: string;
  direction: ResolverDirection;
  vpc_id: string;
  ip_addresses: string[];
  status: ResolverEndpointStatus;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface ResolverRule {
  id: string;
  owner_id: string;
  name: string;
  domain_name: string;
  rule_type: ResolverRuleType;
  resolver_endpoint_id: string | null;
  target_ips: string[];
  associated_vpcs: string[];
  status: ResolverRuleStatus;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ListEndpointsParams {
  search?: string;
  direction?: ResolverDirection;
  sort_by?: ResolverEndpointSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface ListRulesParams {
  search?: string;
  rule_type?: ResolverRuleType;
  sort_by?: ResolverRuleSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface ResolverEndpointPayload {
  name: string;
  direction: ResolverDirection;
  vpc_id: string;
  ip_addresses: string[];
  status: ResolverEndpointStatus;
  comment: string;
}

export interface ResolverRulePayload {
  name: string;
  domain_name: string;
  rule_type: ResolverRuleType;
  resolver_endpoint_id: string | null;
  target_ips: string[];
  associated_vpcs: string[];
  status: ResolverRuleStatus;
  comment: string;
}
