"use client";

import { useEffect, useRef } from "react";
import {
  Button,
  Table,
  type TableColumn,
  type TableDensity,
} from "@/components/ui";
import type { DnsRecord, DnsRecordSortBy, SortOrder } from "./types";

export interface DnsRecordsTableProps {
  records: readonly DnsRecord[];
  isLoading: boolean;
  selectedRecordIds: readonly string[];
  sortBy: DnsRecordSortBy;
  sortOrder: SortOrder;
  hasActiveFilters: boolean;
  density?: TableDensity;
  wrapLines?: boolean;
  visibleColumns?: readonly string[];
  onToggleRecord: (recordId: string) => void;
  onToggleAllRecords: (checked: boolean) => void;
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
  selectedRecordIds,
  sortBy,
  sortOrder,
  hasActiveFilters,
  density = "comfortable",
  wrapLines = true,
  visibleColumns,
  onToggleRecord,
  onToggleAllRecords,
  onSort,
  onEdit,
  onCreateClick,
  onClearFilters,
}: DnsRecordsTableProps) {
  const selectAllRef = useRef<HTMLInputElement>(null);

  const selectedSet = new Set(selectedRecordIds);
  const visibleSelectedCount = records.filter((rec) =>
    selectedSet.has(rec.id)
  ).length;
  const allVisibleSelected =
    records.length > 0 && visibleSelectedCount === records.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && visibleSelectedCount < records.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const allColumns: TableColumn<DnsRecord>[] = [
    {
      key: "select",
      header: (
        <input
          ref={selectAllRef}
          type="checkbox"
          aria-label="Select all records on this page"
          checked={allVisibleSelected}
          disabled={records.length === 0 || isLoading}
          onChange={(event) => onToggleAllRecords(event.target.checked)}
          className="h-3.5 w-3.5 cursor-pointer rounded border-[#879596] accent-[#0972d3] disabled:cursor-not-allowed"
        />
      ),
      widthClassName: "w-9",
      align: "center",
      render: (record) => (
        <input
          type="checkbox"
          aria-label={`Select ${record.name} ${record.record_type}`}
          checked={selectedSet.has(record.id)}
          onChange={() => onToggleRecord(record.id)}
          className="h-3.5 w-3.5 cursor-pointer rounded border-[#879596] accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Record name",
      sortable: true,
      render: (record) => (
        <div className="min-w-36">
          <button
            type="button"
            onClick={() => onEdit(record)}
            className="text-left text-[12.5px] leading-[18px] font-medium text-[#0972d3] underline decoration-[#0972d3]/60 underline-offset-2 hover:text-[#033160] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            {record.name}
          </button>
          {record.comment ? (
            <p className="line-clamp-1 text-[11px] leading-4 text-[#545b64]">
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
        <span className="font-mono text-[12px] font-bold text-[#16191f]">
          {record.record_type}
        </span>
      ),
    },
    {
      key: "routing_policy",
      header: "Routing policy",
      render: (record) => (
        <span className="capitalize text-[12.5px] text-[#16191f]">
          {record.routing_policy}
        </span>
      ),
    },
    {
      key: "differentiator",
      header: "Differentiator",
      render: () => <span className="text-[12.5px] text-[#545b64]">-</span>,
    },
    {
      key: "alias",
      header: "Alias",
      render: () => <span className="text-[12.5px] text-[#16191f]">No</span>,
    },
    {
      key: "values",
      header: "Value/Route traffic to",
      render: (record) => (
        <ul className="space-y-0.5 font-mono text-[12px] text-[#16191f]">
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
      render: (record) => (
        <span className="tabular-nums text-[12.5px] text-[#16191f]">
          {record.ttl}
        </span>
      ),
    },
    {
      key: "health_check_id",
      header: "Health check ID",
      render: () => <span className="text-[12.5px] text-[#545b64]">-</span>,
    },
  ];

  const visibleSet = visibleColumns ? new Set(visibleColumns) : null;
  const columns = visibleSet
    ? allColumns.filter(
        (col) =>
          col.key === "select" ||
          col.key === "name" ||
          visibleSet.has(col.key)
      )
    : allColumns;

  return (
    <Table<DnsRecord>
      embedded
      density={density}
      wrapLines={wrapLines}
      caption="DNS records"
      columns={columns}
      data={records}
      rowKey={(record) => record.id}
      isRowSelected={(record) => selectedSet.has(record.id)}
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
