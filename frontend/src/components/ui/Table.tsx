"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { LoadingState } from "./LoadingSpinner";
import { EmptyState } from "./EmptyState";

export type SortDirection = "asc" | "desc";

export interface TableColumn<T> {
  key: string;
  header: string;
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
  className = "",
}: TableProps<T>) {
  if (isLoading) {
    return (
      <div className="rounded border border-[#d5dbdb] bg-white">
        <LoadingState message={loadingLabel} />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div
      className={`overflow-x-auto rounded border border-[#d5dbdb] bg-white ${className}`}
    >
      <table className="min-w-full border-collapse text-left text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="border-b border-[#d5dbdb] bg-[#fafafa] text-xs font-semibold tracking-wide text-[#545b64]">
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
                  className={`whitespace-nowrap px-4 py-3 ${alignClasses[align]} ${column.widthClassName ?? ""}`}
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#16191f] hover:text-[#0972d3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
                    >
                      <span>{column.header}</span>
                      {isSorted ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ArrowDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="h-3.5 w-3.5 text-[#879596]"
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
        <tbody className="divide-y divide-[#eaeded] text-[#16191f]">
          {data.map((row) => (
            <tr
              key={rowKey(row)}
              className="transition-colors hover:bg-[#f2f8fd]"
            >
              {columns.map((column) => {
                const align = column.align ?? "left";
                return (
                  <td
                    key={column.key}
                    className={`px-4 py-3 align-middle ${alignClasses[align]}`}
                  >
                    {column.render(row)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
