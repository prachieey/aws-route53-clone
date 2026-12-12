import type { PaginatedResponse, SortOrder } from "@/features/hosted-zones";

export type { PaginatedResponse, SortOrder };

export type DnsRecordType =
  | "A"
  | "AAAA"
  | "CNAME"
  | "TXT"
  | "MX"
  | "NS"
  | "PTR"
  | "SRV"
  | "CAA";

export const SUPPORTED_DNS_RECORD_TYPES: readonly DnsRecordType[] = [
  "A",
  "AAAA",
  "CNAME",
  "TXT",
  "MX",
  "NS",
  "PTR",
  "SRV",
  "CAA",
] as const;

export type RoutingPolicy = "simple";

export type DnsRecordSortBy =
  | "name"
  | "record_type"
  | "ttl"
  | "created_at"
  | "updated_at";

export type CaaTag = "issue" | "issuewild" | "iodef";

export const SUPPORTED_CAA_TAGS: readonly CaaTag[] = [
  "issue",
  "issuewild",
  "iodef",
] as const;

export interface DnsRecord {
  id: string;
  hosted_zone_id: string;
  name: string;
  record_type: DnsRecordType;
  ttl: number;
  values: string[];
  routing_policy: RoutingPolicy;
  comment: string;
  created_at: string;
  updated_at: string;
}

export interface ListDnsRecordsParams {
  search?: string;
  record_type?: DnsRecordType;
  sort_by?: DnsRecordSortBy;
  sort_order?: SortOrder;
  page?: number;
  page_size?: number;
}

export interface CreateDnsRecordPayload {
  name: string;
  record_type: DnsRecordType;
  ttl: number;
  values: string[];
  routing_policy?: RoutingPolicy;
  comment?: string;
}

export interface UpdateDnsRecordPayload {
  name?: string;
  record_type?: DnsRecordType;
  ttl?: number;
  values?: string[];
  routing_policy?: RoutingPolicy;
  comment?: string;
}

export interface SimpleValueRow {
  kind: "simple";
  value: string;
}

export interface MxValueRow {
  kind: "mx";
  priority: string;
  target: string;
}

export interface SrvValueRow {
  kind: "srv";
  priority: string;
  weight: string;
  port: string;
  target: string;
}

export interface CaaValueRow {
  kind: "caa";
  flags: string;
  tag: CaaTag;
  value: string;
}

export type RecordValueRow =
  | SimpleValueRow
  | MxValueRow
  | SrvValueRow
  | CaaValueRow;
