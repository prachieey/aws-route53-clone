"use client";

import Link from "next/link";
import { Copy } from "lucide-react";
import {
  Button,
  Table,
  type TableColumn,
  type TableDensity,
} from "@/components/ui";
import { formatTimestamp, formatZoneTypeLabel } from "./formatters";
import type { HostedZone, HostedZoneSortBy, SortOrder } from "./types";

export interface HostedZonesTableProps {
  zones: readonly HostedZone[];
  isLoading: boolean;
  selectedZoneId: string | null;
  sortBy: HostedZoneSortBy;
  sortOrder: SortOrder;
  hasActiveFilters: boolean;
  density?: TableDensity;
  wrapLines?: boolean;
  visibleColumns?: readonly string[];
  onSelectZone: (zoneId: string) => void;
  onCopyZoneId: (zoneId: string) => void;
  onSort: (columnKey: HostedZoneSortBy) => void;
  onEdit: (zone: HostedZone) => void;
  onDelete: (zone: HostedZone) => void;
  onCreateClick: () => void;
  onClearFilters: () => void;
}

const SORTABLE_KEYS = new Set<string>([
  "name",
  "zone_type",
  "record_count",
  "created_at",
  "updated_at",
]);

function isSortableKey(value: string): value is HostedZoneSortBy {
  return SORTABLE_KEYS.has(value);
}

export function HostedZonesTable({
  zones,
  isLoading,
  selectedZoneId,
  sortBy,
  sortOrder,
  hasActiveFilters,
  density = "comfortable",
  wrapLines = true,
  visibleColumns,
  onSelectZone,
  onCopyZoneId,
  onSort,
  onEdit,
  onDelete,
  onCreateClick,
  onClearFilters,
}: HostedZonesTableProps) {
  const allColumns: TableColumn<HostedZone>[] = [
    {
      key: "select",
      header: "",
      widthClassName: "w-10",
      align: "center",
      render: (zone) => (
        <input
          type="radio"
          name="selected-hosted-zone"
          aria-label={`Select ${zone.name}`}
          checked={selectedZoneId === zone.id}
          onChange={() => onSelectZone(zone.id)}
          className="h-3.5 w-3.5 cursor-pointer accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Domain name",
      sortable: true,
      render: (zone) => (
        <Link
          href={`/hosted-zones/${encodeURIComponent(zone.id)}`}
          className="whitespace-nowrap text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          {zone.name}
        </Link>
      ),
    },
    {
      key: "zone_type",
      header: "Type",
      sortable: true,
      render: (zone) => (
        <span className="text-[13px] text-[#16191f]">
          {formatZoneTypeLabel(zone.zone_type)}
        </span>
      ),
    },
    {
      key: "record_count",
      header: "Record count",
      sortable: true,
      align: "right",
      render: (zone) => (
        <span className="tabular-nums text-[13px] text-[#16191f]">
          {zone.record_count}
        </span>
      ),
    },
    {
      key: "comment",
      header: "Description",
      render: (zone) =>
        zone.comment ? (
          <span className="line-clamp-1 max-w-xs text-[13px] text-[#16191f]">
            {zone.comment}
          </span>
        ) : (
          <span className="text-[13px] text-[#687078]">-</span>
        ),
    },
    {
      key: "id",
      header: "Hosted zone ID",
      render: (zone) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCopyZoneId(zone.id)}
            aria-label={`Copy hosted zone ID ${zone.id}`}
            title="Copy hosted zone ID"
            className="rounded-[2px] p-0.5 text-[#545b64] hover:bg-[#eaeded] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0972d3]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span className="font-mono text-[12px] text-[#16191f]">
            {zone.id}
          </span>
        </div>
      ),
    },
    {
      key: "created_at",
      header: "Created",
      sortable: true,
      render: (zone) => (
        <span className="whitespace-nowrap text-[12px] text-[#545b64]">
          {formatTimestamp(zone.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (zone) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            aria-label={`Edit ${zone.name}`}
            onClick={() => onEdit(zone)}
            className="font-semibold text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${zone.name}`}
            onClick={() => onDelete(zone)}
            className="font-semibold text-[#d13212] hover:text-[#99220a] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d13212]"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  const visibleSet = visibleColumns ? new Set(visibleColumns) : null;
  const columns = visibleSet
    ? allColumns.filter(
        (col) =>
          col.key === "select" ||
          col.key === "name" ||
          col.key === "actions" ||
          visibleSet.has(col.key)
      )
    : allColumns;

  return (
    <Table<HostedZone>
      embedded
      density={density}
      wrapLines={wrapLines}
      caption="Hosted zones"
      columns={columns}
      data={zones}
      rowKey={(zone) => zone.id}
      isRowSelected={(zone) => selectedZoneId === zone.id}
      isLoading={isLoading}
      loadingLabel="Loading hosted zones..."
      sortBy={sortBy}
      sortDirection={sortOrder}
      onSort={(key) => {
        if (isSortableKey(key)) {
          onSort(key);
        }
      }}
      emptyTitle={
        hasActiveFilters ? "No matching hosted zones" : "No hosted zones yet"
      }
      emptyDescription={
        hasActiveFilters
          ? "No hosted zones matched your current search or type filter."
          : "Create your first hosted zone to start organizing DNS records for a domain."
      }
      emptyAction={
        hasActiveFilters ? (
          <Button type="button" variant="secondary" onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : (
          <Button type="button" variant="primary" onClick={onCreateClick}>
            Create hosted zone
          </Button>
        )
      }
    />
  );
}
