import { apiDownload, apiRequest } from "@/lib/api-client";
import type {
  BindImportPayload,
  BindImportResponse,
  BulkDeleteDnsRecordsResponse,
  CreateDnsRecordPayload,
  DnsRecord,
  ExportFormat,
  ListDnsRecordsParams,
  PaginatedResponse,
  UpdateDnsRecordPayload,
} from "./types";

function buildListQuery(params: ListDnsRecordsParams): string {
  const query = new URLSearchParams();

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query.set("search", trimmedSearch);
  }
  if (params.record_type) {
    query.set("record_type", params.record_type);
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

function zoneRecordsBasePath(zoneId: string): string {
  return `/hosted-zones/${encodeURIComponent(zoneId)}/records`;
}

export async function listDnsRecords(
  zoneId: string,
  params: ListDnsRecordsParams = {}
): Promise<PaginatedResponse<DnsRecord>> {
  return apiRequest<PaginatedResponse<DnsRecord>>(
    `${zoneRecordsBasePath(zoneId)}${buildListQuery(params)}`,
    { method: "GET" }
  );
}

export async function createDnsRecord(
  zoneId: string,
  payload: CreateDnsRecordPayload
): Promise<DnsRecord> {
  return apiRequest<DnsRecord>(zoneRecordsBasePath(zoneId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getDnsRecord(
  zoneId: string,
  recordId: string
): Promise<DnsRecord> {
  return apiRequest<DnsRecord>(
    `${zoneRecordsBasePath(zoneId)}/${encodeURIComponent(recordId)}`,
    { method: "GET" }
  );
}

export async function updateDnsRecord(
  zoneId: string,
  recordId: string,
  payload: UpdateDnsRecordPayload
): Promise<DnsRecord> {
  const body: UpdateDnsRecordPayload = {};
  if (payload.name !== undefined) {
    body.name = payload.name;
  }
  if (payload.record_type !== undefined) {
    body.record_type = payload.record_type;
  }
  if (payload.ttl !== undefined) {
    body.ttl = payload.ttl;
  }
  if (payload.values !== undefined) {
    body.values = payload.values;
  }
  if (payload.routing_policy !== undefined) {
    body.routing_policy = payload.routing_policy;
  }
  if (payload.comment !== undefined) {
    body.comment = payload.comment;
  }

  if (Object.keys(body).length === 0) {
    throw new Error(
      "At least one editable field ('name', 'record_type', 'ttl', 'values', 'routing_policy', or 'comment') must be provided."
    );
  }

  return apiRequest<DnsRecord>(
    `${zoneRecordsBasePath(zoneId)}/${encodeURIComponent(recordId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    }
  );
}

export async function deleteDnsRecord(
  zoneId: string,
  recordId: string
): Promise<void> {
  return apiRequest<void>(
    `${zoneRecordsBasePath(zoneId)}/${encodeURIComponent(recordId)}`,
    { method: "DELETE" }
  );
}

export async function bulkDeleteDnsRecords(
  zoneId: string,
  recordIds: readonly string[]
): Promise<BulkDeleteDnsRecordsResponse> {
  return apiRequest<BulkDeleteDnsRecordsResponse>(
    `${zoneRecordsBasePath(zoneId)}/bulk-delete`,
    {
      method: "POST",
      body: JSON.stringify({ record_ids: [...recordIds] }),
    }
  );
}

export async function importBindZone(
  zoneId: string,
  payload: BindImportPayload
): Promise<BindImportResponse> {
  return apiRequest<BindImportResponse>(
    `${zoneRecordsBasePath(zoneId)}/import-bind`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function exportHostedZone(
  zoneId: string,
  zoneName: string,
  format: ExportFormat,
  recordIds?: readonly string[]
): Promise<string> {
  const query = new URLSearchParams({ format });
  if (recordIds && recordIds.length > 0) {
    query.set("record_ids", recordIds.join(","));
  }
  const extension = format === "bind" ? "zone" : "json";
  const fallback = `${zoneName}.${extension}`;
  return apiDownload(
    `/hosted-zones/${encodeURIComponent(zoneId)}/export?${query.toString()}`,
    fallback
  );
}
