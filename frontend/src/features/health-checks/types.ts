export type HealthCheckProtocol = "HTTP" | "HTTPS" | "TCP";
export type HealthCheckStatus = "healthy" | "unhealthy" | "impaired";
export type HealthCheckSortBy =
  | "name"
  | "protocol"
  | "status"
  | "interval_seconds"
  | "created_at"
  | "updated_at";
export type SortOrder = "asc" | "desc";

export interface HealthCheck {
  id: string;
  owner_id: string;
  name: string;
  protocol: HealthCheckProtocol;
  endpoint: string;
  port: number;
  path: string;
  interval_seconds: 10 | 30;
  failure_threshold: number;
  status: HealthCheckStatus;
  last_checked_at: string;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface HealthCheckSummary {
  total: number;
  healthy: number;
  unhealthy: number;
  impaired: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ListHealthChecksParams {
  search?: string;
  status?: HealthCheckStatus;
  protocol?: HealthCheckProtocol;
  sort_by?: HealthCheckSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface HealthCheckCreatePayload {
  name: string;
  protocol: HealthCheckProtocol;
  endpoint: string;
  port: number;
  path: string;
  interval_seconds: 10 | 30;
  failure_threshold: number;
  status: HealthCheckStatus;
  comment: string;
}

export interface HealthCheckUpdatePayload {
  name?: string;
  protocol?: HealthCheckProtocol;
  endpoint?: string;
  port?: number;
  path?: string;
  interval_seconds?: 10 | 30;
  failure_threshold?: number;
  status?: HealthCheckStatus;
  comment?: string;
}
