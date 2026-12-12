export type TrafficPolicyRoutingType =
  | "weighted"
  | "latency"
  | "failover"
  | "geolocation"
  | "geoproximity";

export type TrafficPolicySortBy =
  | "name"
  | "routing_type"
  | "version"
  | "created_at"
  | "updated_at";

export type SortOrder = "asc" | "desc";

export interface TrafficPolicyEndpoint {
  target: string;
  weight?: number | null;
  region?: string | null;
  failover_role?: "primary" | "secondary" | null;
}

export interface TrafficPolicy {
  id: string;
  owner_id: string;
  name: string;
  routing_type: TrafficPolicyRoutingType;
  version: number;
  comment: string;
  endpoints: TrafficPolicyEndpoint[];
  associated_records: string[];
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

export interface ListTrafficPoliciesParams {
  search?: string;
  routing_type?: TrafficPolicyRoutingType;
  sort_by?: TrafficPolicySortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface TrafficPolicyCreatePayload {
  name: string;
  routing_type: TrafficPolicyRoutingType;
  comment: string;
  endpoints: TrafficPolicyEndpoint[];
  associated_records: string[];
}

export interface TrafficPolicyUpdatePayload {
  name?: string;
  routing_type?: TrafficPolicyRoutingType;
  comment?: string;
  endpoints?: TrafficPolicyEndpoint[];
  associated_records?: string[];
  bump_version?: boolean;
}
