"use client";

import Link from "next/link";
import { CheckCircle2, Copy, Info } from "lucide-react";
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
  ownerLabel?: string;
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
  ownerLabel = "admin",
  sortBy,
  sortOrder,
  hasActiveFilters,
  density = "comfortable",
  wrapLines = true,
  visibleColumns,
  onSelectZone,
  onCopyZoneId,
  onSort,
  onCreateClick,
  onClearFilters,
}: HostedZonesTableProps) {
  const allColumns: TableColumn<HostedZone>[] = [
    {
      key: "select",
      header: "",
      widthClassName: "w-9",
      align: "center",
      render: (zone) => (
        <input
          type="checkbox"
          aria-label={`Select ${zone.name}`}
          checked={selectedZoneId === zone.id}
          onChange={() => onSelectZone(zone.id)}
          className="h-3.5 w-3.5 cursor-pointer rounded border-[#879596] accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Hosted zone name",
      sortable: true,
      render: (zone) => (
        <Link
          href={`/hosted-zones/${encodeURIComponent(zone.id)}`}
          className="whitespace-nowrap text-[12.5px] font-medium text-[#0972d3] underline decoration-[#0972d3]/60 underline-offset-2 hover:text-[#033160] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          {zone.name}
        </Link>
      ),
    },
    {
      key: "tier",
      header: "Tier",
      render: () => (
        <span className="text-[12.5px] text-[#16191f]">Standard</span>
      ),
    },
    {
      key: "zone_type",
      header: "Type",
      sortable: true,
      render: (zone) =>
        zone.zone_type === "public" ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12.5px] font-medium text-[#037f0c]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formatZoneTypeLabel(zone.zone_type)}</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12.5px] font-medium text-[#0972d3]">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formatZoneTypeLabel(zone.zone_type)}</span>
          </span>
        ),
    },
    {
      key: "created_by",
      header: "Created by",
      render: () => (
        <span className="whitespace-nowrap text-[12.5px] text-[#16191f]">
          {ownerLabel}
        </span>
      ),
    },
    {
      key: "record_count",
      header: "Record count",
      sortable: true,
      render: (zone) => (
        <span className="tabular-nums text-[12.5px] text-[#16191f]">
          {zone.record_count}
        </span>
      ),
    },
    {
      key: "comment",
      header: "Description",
      render: (zone) =>
        zone.comment ? (
          <span className="line-clamp-1 max-w-xs text-[12.5px] text-[#16191f]">
            {zone.comment}
          </span>
        ) : (
          <span className="text-[12.5px] text-[#687078]">-</span>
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
