export type HostedZoneType = "public" | "private";

export type HostedZoneSortBy =
  | "name"
  | "zone_type"
  | "record_count"
  | "created_at"
  | "updated_at";

export type SortOrder = "asc" | "desc";

export interface HostedZone {
  id: string;
  owner_id: string;
  name: string;
  zone_type: HostedZoneType;
  comment: string;
  nameservers: string[];
  record_count: number;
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

export interface ListHostedZonesParams {
  search?: string;
  zone_type?: HostedZoneType;
  sort_by?: HostedZoneSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface CreateHostedZonePayload {
  name: string;
  zone_type: HostedZoneType;
  comment: string;
}

export interface UpdateHostedZonePayload {
  zone_type?: HostedZoneType;
  comment?: string;
}
