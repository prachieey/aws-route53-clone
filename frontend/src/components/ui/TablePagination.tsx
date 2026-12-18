"use client";

import Pagination from "@cloudscape-design/components/pagination";
import { ChevronDown } from "lucide-react";

export interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  isLoading?: boolean;
  singularLabel: string;
  pluralLabel: string;
  navAriaLabel: string;
  pageSizeSelectId: string;
  previousAriaLabel: string;
  nextAriaLabel: string;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

type PageToken = number | "ellipsis-left" | "ellipsis-right";

export function buildPaginationTokens(
  currentPage: number,
  totalPages: number
): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const tokens: PageToken[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    tokens.push("ellipsis-left");
  }

  for (let p = left; p <= right; p += 1) {
    tokens.push(p);
  }

  if (right < totalPages - 1) {
    tokens.push("ellipsis-right");
  }

  tokens.push(totalPages);
  return tokens;
}

export function TablePagination({
  page,
  pageSize,
  total,
  totalPages,
  isLoading = false,
  singularLabel,
  pluralLabel,
  navAriaLabel,
  pageSizeSelectId,
  previousAriaLabel,
  nextAriaLabel,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  if (total === 0) {
    return null;
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <nav
      aria-label={navAriaLabel}
      className="flex flex-col gap-2.5 border-t border-[#eaeded] bg-white px-5 py-2.5 text-[12px] sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-[#545b64]">
        Showing <span className="font-bold text-[#16191f]">{startItem}</span>
        &ndash;<span className="font-bold text-[#16191f]">{endItem}</span> of{" "}
        <span className="font-bold text-[#16191f]">{total}</span>{" "}
        {total === 1 ? singularLabel : pluralLabel}
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <label htmlFor={pageSizeSelectId} className="text-[12px] text-[#545b64]">
            Rows per page
          </label>
          <div className="relative">
            <select
              id={pageSizeSelectId}
              value={pageSize}
              disabled={isLoading}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              className="h-[28px] appearance-none rounded-[8px] border border-[#879596] bg-white pr-7 pl-2.5 text-[12px] text-[#16191f] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25 disabled:opacity-60"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Pagination
            currentPageIndex={page}
            pagesCount={effectiveTotalPages}
            disabled={isLoading}
            onChange={({ detail }) => onPageChange(detail.currentPageIndex)}
            ariaLabels={{
              nextPageLabel: nextAriaLabel,
              previousPageLabel: previousAriaLabel,
              pageLabel: (pageNumber) => `Page ${pageNumber}`,
            }}
          />
          <span className="sr-only">
            Page {page} of {effectiveTotalPages}
          </span>
        </div>
      </div>
    </nav>
  );
}
