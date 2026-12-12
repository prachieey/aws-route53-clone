"use client";

import { TablePagination } from "@/components/ui";

export interface HostedZonesPaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  isLoading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

export function HostedZonesPagination(props: HostedZonesPaginationProps) {
  return (
    <TablePagination
      {...props}
      singularLabel="hosted zone"
      pluralLabel="hosted zones"
      navAriaLabel="Pagination"
      pageSizeSelectId="hosted-zones-page-size"
      previousAriaLabel="Previous page"
      nextAriaLabel="Next page"
    />
  );
}
