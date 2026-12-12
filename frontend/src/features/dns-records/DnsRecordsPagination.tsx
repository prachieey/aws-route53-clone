"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";

export interface DnsRecordsPaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  isLoading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export function DnsRecordsPagination({
  page,
  pageSize,
  total,
  totalPages,
  isLoading = false,
  onPageChange,
  onPageSizeChange,
}: DnsRecordsPaginationProps) {
  if (total === 0) {
    return null;
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <nav
      aria-label="DNS records pagination"
      className="flex flex-col gap-2.5 border-t border-[#eaeded] bg-[#fafafa] px-4 py-2.5 text-[12px] sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-[#545b64]">
        Showing <span className="font-bold text-[#16191f]">{startItem}</span>
        &ndash;<span className="font-bold text-[#16191f]">{endItem}</span> of{" "}
        <span className="font-bold text-[#16191f]">{total}</span>{" "}
        {total === 1 ? "record" : "records"}
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <label
            htmlFor="dns-records-page-size"
            className="text-[12px] text-[#545b64]"
          >
            Rows per page
          </label>
          <select
            id="dns-records-page-size"
            value={pageSize}
            disabled={isLoading}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="h-[26px] rounded-[3px] border border-[#879596] bg-white px-2 text-[12px] text-[#16191f] focus:border-[#0972d3] focus:outline-none focus:ring-1 focus:ring-[#0972d3] disabled:opacity-60"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
            disabled={isLoading || page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous records page"
          >
            Previous
          </Button>
          <span className="whitespace-nowrap px-1 text-[12px] text-[#545b64]">
            Page <span className="font-bold text-[#16191f]">{page}</span> of{" "}
            <span className="font-bold text-[#16191f]">
              {effectiveTotalPages}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
            disabled={isLoading || page >= effectiveTotalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next records page"
          >
            Next
          </Button>
        </div>
      </div>
    </nav>
  );
}
