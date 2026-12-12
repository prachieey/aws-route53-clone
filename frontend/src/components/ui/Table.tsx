"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { LoadingState } from "./LoadingSpinner";
import { EmptyState } from "./EmptyState";

export type SortDirection = "asc" | "desc";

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
  className = "",
}: TableProps<T>) {
  const wrapperClass = embedded
    ? `overflow-x-auto bg-white ${className}`
    : `awsui-container overflow-x-auto ${className}`;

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
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
        className={embedded ? "rounded-none border-0 shadow-none" : ""}
      />
    );
  }

  return (
    <div className={wrapperClass}>
      <table className="min-w-full border-collapse text-left text-[14px] leading-5">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className="border-y border-[#e9ebed] bg-[#ffffff] text-[13px] font-bold text-[#414d5c]">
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
                  className={`whitespace-nowrap border-r border-[#e9ebed] px-4 py-2.5 last:border-r-0 ${alignClasses[align]} ${column.widthClassName ?? ""}`}
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(column.key)}
                      className="inline-flex items-center gap-1.5 font-bold text-[#414d5c] hover:text-[#000716] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
                    >
                      <span>{column.header}</span>
                      {isSorted ? (
                        sortDirection === "asc" ? (
                          <ArrowUp className="h-3.5 w-3.5 text-[#0972d3]" aria-hidden="true" />
                        ) : (
                          <ArrowDown
                            className="h-3.5 w-3.5 text-[#0972d3]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        <ArrowUpDown
                          className="h-3.5 w-3.5 text-[#7d8998]"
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
        <tbody className="divide-y divide-[#e9ebed] text-[#000716]">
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
                    className={`px-4 py-2.5 align-middle ${alignClasses[align]}`}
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
