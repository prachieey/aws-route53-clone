"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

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
  const pageTokens = buildPaginationTokens(page, effectiveTotalPages);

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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
            disabled={isLoading || page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label={previousAriaLabel}
          >
            Previous
          </Button>

          <div className="flex items-center gap-0.5" role="list" aria-label="Page numbers">
            {pageTokens.map((token) =>
              typeof token === "number" ? (
                <button
                  key={token}
                  type="button"
                  disabled={isLoading || token === page}
                  onClick={() => onPageChange(token)}
                  aria-label={`Page ${token}`}
                  aria-current={token === page ? "page" : undefined}
                  className={`min-w-[26px] rounded-[6px] px-1.5 py-1 text-center text-[12px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3] ${
                    token === page
                      ? "bg-[#0972d3] font-bold text-white"
                      : "font-medium text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] disabled:cursor-not-allowed disabled:opacity-50"
                  }`}
                >
                  {token}
                </button>
              ) : (
                <span
                  key={token}
                  aria-hidden="true"
                  className="px-1 text-[12px] text-[#545b64]"
                >
                  &hellip;
                </span>
              )
            )}
          </div>

          <span className="sr-only">
            Page {page} of {effectiveTotalPages}
          </span>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
            disabled={isLoading || page >= effectiveTotalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label={nextAriaLabel}
          >
            Next
          </Button>
        </div>
      </div>
    </nav>
  );
}
