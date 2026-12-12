"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Table, type TableColumn } from "@/components/ui";
import type { DnsRecord, DnsRecordSortBy, SortOrder } from "./types";

export interface DnsRecordsTableProps {
  records: readonly DnsRecord[];
  isLoading: boolean;
  sortBy: DnsRecordSortBy;
  sortOrder: SortOrder;
  hasActiveFilters: boolean;
  onSort: (columnKey: DnsRecordSortBy) => void;
  onEdit: (record: DnsRecord) => void;
  onDelete: (record: DnsRecord) => void;
  onCreateClick: () => void;
  onClearFilters: () => void;
}

const SORTABLE_KEYS = new Set<string>([
  "name",
  "record_type",
  "ttl",
  "created_at",
  "updated_at",
]);

function isSortableKey(value: string): value is DnsRecordSortBy {
  return SORTABLE_KEYS.has(value);
}

export function DnsRecordsTable({
  records,
  isLoading,
  sortBy,
  sortOrder,
  hasActiveFilters,
  onSort,
  onEdit,
  onDelete,
  onCreateClick,
  onClearFilters,
}: DnsRecordsTableProps) {
  const columns: TableColumn<DnsRecord>[] = [
    {
      key: "name",
      header: "Record name",
      sortable: true,
      render: (record) => (
        <div className="min-w-40">
          <p className="font-mono text-xs font-semibold text-[#16191f]">
            {record.name}
          </p>
          {record.comment ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-[#545b64]">
              {record.comment}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "record_type",
      header: "Type",
      sortable: true,
      render: (record) => (
        <Badge
          variant={
            record.record_type === "CNAME"
              ? "warning"
              : record.record_type === "A" || record.record_type === "AAAA"
                ? "info"
                : "neutral"
          }
        >
          {record.record_type}
        </Badge>
      ),
    },
    {
      key: "routing_policy",
      header: "Routing policy",
      render: (record) => (
        <span className="capitalize text-xs text-[#545b64]">
          {record.routing_policy}
        </span>
      ),
    },
    {
      key: "values",
      header: "Value / Route traffic to",
      render: (record) => (
        <ul className="space-y-0.5 font-mono text-xs text-[#16191f]">
          {record.values.map((val, idx) => (
            <li key={`${record.id}-${idx}`} className="break-all">
              {val}
            </li>
          ))}
        </ul>
      ),
    },
    {
      key: "ttl",
      header: "TTL (seconds)",
      sortable: true,
      align: "right",
      render: (record) => (
        <span className="tabular-nums text-xs text-[#16191f]">
          {record.ttl}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (record) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<Pencil className="h-3.5 w-3.5" />}
            aria-label={`Edit ${record.name} ${record.record_type}`}
            onClick={() => onEdit(record)}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#d13212]" />}
            aria-label={`Delete ${record.name} ${record.record_type}`}
            className="text-[#d13212] hover:bg-[#fdf3f1]"
            onClick={() => onDelete(record)}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Table<DnsRecord>
      caption="DNS records"
      columns={columns}
      data={records}
      rowKey={(record) => record.id}
      isLoading={isLoading}
      loadingLabel="Loading DNS records..."
      sortBy={sortBy}
      sortDirection={sortOrder}
      onSort={(key) => {
        if (isSortableKey(key)) {
          onSort(key);
        }
      }}
      emptyTitle={
        hasActiveFilters ? "No matching DNS records" : "No DNS records yet"
      }
      emptyDescription={
        hasActiveFilters
          ? "No DNS records matched your current search or record type filter."
          : "Create your first DNS record (A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, or CAA) in this hosted zone."
      }
      emptyAction={
        hasActiveFilters ? (
          <Button type="button" variant="secondary" onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : (
          <Button type="button" variant="primary" onClick={onCreateClick}>
            Create record
          </Button>
        )
      }
    />
  );
}
