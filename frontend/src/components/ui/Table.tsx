"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import { LoadingState } from "./LoadingSpinner";
import { EmptyState } from "./EmptyState";

export type SortDirection = "asc" | "desc";
export type TableDensity = "comfortable" | "compact";

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  sortable?: boolean;
  align?: "left" | "right" | "center";
  widthClassName?: string;
  render: (row: T) => ReactNode;
}

export interface TableProps<T> {
  columns: readonly TableColumn<T>[];
  data: readonly T[];
  rowKey: (row: T) => string;
  sortBy?: string;
  sortDirection?: SortDirection;
  onSort?: (columnKey: string) => void;
  isLoading?: boolean;
  loadingLabel?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  caption?: string;
  embedded?: boolean;
  density?: TableDensity;
  wrapLines?: boolean;
  isRowSelected?: (row: T) => boolean;
  className?: string;
}

const alignClasses: Record<"left" | "right" | "center", string> = {
  left: "text-left",
  right: "text-right",
  center: "text-center",
};

export function Table<T>({
  columns,
  data,
  rowKey,
  sortBy,
  sortDirection = "asc",
  onSort,
  isLoading = false,
  loadingLabel = "Loading records...",
  emptyTitle = "No items found",
  emptyDescription = "No matching records were found.",
  emptyAction,
  caption,
  embedded = false,
  density = "comfortable",
  wrapLines = true,
  isRowSelected,
  className = "",
}: TableProps<T>) {
  const wrapperClass = embedded
    ? `overflow-x-auto bg-white ${className}`
    : `awsui-container overflow-x-auto ${className}`;

  const headerCellPadding =
    density === "compact" ? "px-3 py-1.5" : "px-3.5 py-2";
  const bodyCellPadding =
    density === "compact" ? "px-3 py-1" : "px-3.5 py-2";

  if (isLoading) {
    return (
      <div className={embedded ? "bg-white py-6" : "awsui-container py-6"}>
        <LoadingState message={loadingLabel} />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        embedded={embedded}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className={wrapperClass}>
      <table className="min-w-full border-collapse text-left text-[13px] leading-[18px]">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="border-b border-[#d5dbdb] bg-white text-[13px] font-bold text-[#414d5c]">
          <tr>
            {columns.map((column) => {
              const isSorted = sortBy === column.key;
              const align = column.align ?? "left";
              const ariaSort = column.sortable
                ? isSorted
                  ? sortDirection === "asc"
                    ? "ascending"
                    : "descending"
                  : "none"
                : undefined;

              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={`whitespace-nowrap border-r border-[#e9ebed] last:border-r-0 ${headerCellPadding} ${alignClasses[align]} ${column.widthClassName ?? ""}`}
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className="group inline-flex items-center gap-1 font-bold text-[#414d5c] hover:text-[#000716] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
                    >
                      <span>{column.header}</span>
                      {isSorted ? (
                        sortDirection === "asc" ? (
                          <ChevronUp
                            className="h-3.5 w-3.5 text-[#0972d3]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronDown
                            className="h-3.5 w-3.5 text-[#0972d3]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ChevronsUpDown
                          className="h-3.5 w-3.5 text-[#879596] opacity-70 group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#e9ebed] text-[#16191f]">
          {data.map((row) => {
            const selected = isRowSelected ? isRowSelected(row) : false;
            return (
              <tr
                key={rowKey(row)}
                aria-selected={selected || undefined}
                className={`transition-colors ${
                  selected ? "bg-[#f2f8fd]" : "hover:bg-[#f2f8fd]"
                }`}
              >
                {columns.map((column) => {
                  const align = column.align ?? "left";
                  return (
                    <td
                      key={column.key}
                      className={`${bodyCellPadding} align-top ${alignClasses[align]} ${
                        wrapLines ? "" : "whitespace-nowrap"
                      }`}
                    >
                      {column.render(row)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
