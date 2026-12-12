"use client";

import { TablePagination } from "@/components/ui";

export interface DnsRecordsPaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  isLoading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

export function DnsRecordsPagination(props: DnsRecordsPaginationProps) {
  return (
    <TablePagination
      {...props}
      singularLabel="record"
      pluralLabel="records"
      navAriaLabel="DNS records pagination"
      pageSizeSelectId="dns-records-page-size"
      previousAriaLabel="Previous records page"
      nextAriaLabel="Next records page"
    />
  );
}
