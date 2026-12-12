export type ProfileStatus = "COMPLETE" | "FAILED";
export type ProfileResourceType =
  | "VPC"
  | "HOSTED_ZONE"
  | "RESOLVER_RULE"
  | "FIREWALL_RULE_GROUP";
export type ProfileSortBy = "name" | "status" | "created_at" | "updated_at";
export type SortOrder = "asc" | "desc";

export interface ProfileAssociation {
  id: string;
  profile_id: string;
  resource_type: ProfileResourceType;
  resource_id: string;
  resource_name: string;
  created_at: string;
}

export interface DnsProfile {
  id: string;
  owner_id: string;
  name: string;
  status: ProfileStatus;
  comment: string;
  association_count: number;
  associations: ProfileAssociation[];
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

export interface ListProfilesParams {
  search?: string;
  status?: ProfileStatus;
  sort_by?: ProfileSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface ProfileCreatePayload {
  name: string;
  status?: ProfileStatus;
  comment: string;
}

export interface ProfileUpdatePayload {
  name?: string;
  status?: ProfileStatus;
  comment?: string;
}

export interface ProfileAssociationCreatePayload {
  resource_type: ProfileResourceType;
  resource_id: string;
  resource_name: string;
}
