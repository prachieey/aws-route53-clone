"use client";

import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { Badge, Button, Table, type TableColumn } from "@/components/ui";
import { formatTimestamp, formatZoneTypeLabel } from "./formatters";
import type { HostedZone, HostedZoneSortBy, SortOrder } from "./types";

export interface HostedZonesTableProps {
  zones: readonly HostedZone[];
  isLoading: boolean;
  sortBy: HostedZoneSortBy;
  sortOrder: SortOrder;
  hasActiveFilters: boolean;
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
  sortBy,
  sortOrder,
  hasActiveFilters,
  onSort,
  onEdit,
  onDelete,
  onCreateClick,
  onClearFilters,
}: HostedZonesTableProps) {
  const columns: TableColumn<HostedZone>[] = [
    {
      key: "name",
      header: "Domain name",
      sortable: true,
      render: (zone) => (
        <div className="min-w-44">
          <Link
            href={`/hosted-zones/${encodeURIComponent(zone.id)}`}
            className="font-semibold text-[#0972d3] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            {zone.name}
          </Link>
          <p className="mt-0.5 font-mono text-xs text-[#545b64]">{zone.id}</p>
        </div>
      ),
    },
    {
      key: "zone_type",
      header: "Type",
      sortable: true,
      render: (zone) => (
        <Badge variant={zone.zone_type === "public" ? "info" : "neutral"}>
          {formatZoneTypeLabel(zone.zone_type)}
        </Badge>
      ),
    },
    {
      key: "record_count",
      header: "Record count",
      sortable: true,
      align: "right",
      render: (zone) => (
        <span className="tabular-nums text-[#16191f]">{zone.record_count}</span>
      ),
    },
    {
      key: "comment",
      header: "Description",
      render: (zone) =>
        zone.comment ? (
          <span className="line-clamp-2 max-w-xs text-xs text-[#16191f]">
            {zone.comment}
          </span>
        ) : (
          <span className="text-xs text-[#879596]">—</span>
        ),
    },
    {
      key: "created_at",
      header: "Created",
      sortable: true,
      render: (zone) => (
        <span className="whitespace-nowrap text-xs text-[#545b64]">
          {formatTimestamp(zone.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (zone) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<Pencil className="h-3.5 w-3.5" />}
            aria-label={`Edit ${zone.name}`}
            onClick={() => onEdit(zone)}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#d13212]" />}
            aria-label={`Delete ${zone.name}`}
            className="text-[#d13212] hover:bg-[#fdf3f1]"
            onClick={() => onDelete(zone)}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Table<HostedZone>
      caption="Hosted zones"
      columns={columns}
      data={zones}
      rowKey={(zone) => zone.id}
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
