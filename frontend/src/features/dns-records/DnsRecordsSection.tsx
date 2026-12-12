"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, Search, X } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Select,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import type { HostedZone } from "@/features/hosted-zones";
import { deleteDnsRecord, listDnsRecords } from "./dns-records-api";
import { DnsRecordFormModal } from "./DnsRecordFormModal";
import { DnsRecordsPagination } from "./DnsRecordsPagination";
import { DnsRecordsTable } from "./DnsRecordsTable";
import type {
  DnsRecord,
  DnsRecordSortBy,
  DnsRecordType,
  SortOrder,
} from "./types";
import { SUPPORTED_DNS_RECORD_TYPES } from "./types";

export interface DnsRecordsSectionProps {
  zone: HostedZone;
  onRecordCountChange?: (zoneId: string, delta: number) => void;
}

const RECORD_TYPE_FILTER_OPTIONS = [
  { value: "", label: "All record types" },
  ...SUPPORTED_DNS_RECORD_TYPES.map((type) => ({
    value: type,
    label: type,
  })),
] as const;

const SEARCH_DEBOUNCE_MS = 250;

export function DnsRecordsSection({
  zone,
  onRecordCountChange,
}: DnsRecordsSectionProps) {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [recordTypeFilter, setRecordTypeFilter] = useState<DnsRecordType | "">(
    ""
  );
  const [sortBy, setSortBy] = useState<DnsRecordSortBy>("name");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    record: DnsRecord | null;
  }>({ isOpen: false, mode: "create", record: null });

  const [recordToDelete, setRecordToDelete] = useState<DnsRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const activeZoneIdRef = useRef(zone.id);
  activeZoneIdRef.current = zone.id;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchRecords = useCallback(
    async (overridePage?: number) => {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const targetZoneId = zone.id;
      const targetPage = overridePage ?? page;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const result = await listDnsRecords(targetZoneId, {
          search: debouncedSearch || undefined,
          record_type: recordTypeFilter || undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
          page: targetPage,
          page_size: pageSize,
        });

        if (
          !isMountedRef.current ||
          seq !== requestSeqRef.current ||
          activeZoneIdRef.current !== targetZoneId
        ) {
          return;
        }

        setRecords(result.items);
        setTotal(result.total);
        setTotalPages(result.total_pages);
        if (overridePage !== undefined) {
          setPage(overridePage);
        }
      } catch (error: unknown) {
        if (
          !isMountedRef.current ||
          seq !== requestSeqRef.current ||
          activeZoneIdRef.current !== targetZoneId
        ) {
          return;
        }

        if (error instanceof ApiError) {
          if (error.status === 401) {
            void refreshSession();
            return;
          }
          setErrorMessage(error.message);
        } else {
          setErrorMessage(
            "Unable to load DNS records. Check that the backend API is running and try again."
          );
        }
      } finally {
        if (
          isMountedRef.current &&
          seq === requestSeqRef.current &&
          activeZoneIdRef.current === targetZoneId
        ) {
          setIsLoading(false);
        }
      }
    },
    [
      zone.id,
      debouncedSearch,
      recordTypeFilter,
      sortBy,
      sortOrder,
      page,
      pageSize,
      refreshSession,
    ]
  );

  useEffect(() => {
    void fetchRecords();
  }, [fetchRecords]);

  const handleSort = (columnKey: DnsRecordSortBy) => {
    setPage(1);
    if (sortBy === columnKey) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(columnKey);
      setSortOrder("asc");
    }
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setRecordTypeFilter("");
    setPage(1);
  };

  const handleFormSuccess = (savedRecord: DnsRecord) => {
    if (
      !isMountedRef.current ||
      savedRecord.hosted_zone_id !== activeZoneIdRef.current
    ) {
      return;
    }

    const isCreate = formModalState.mode === "create";
    setFormModalState({ isOpen: false, mode: "create", record: null });

    if (isCreate) {
      toast.success(
        "DNS record created",
        `${savedRecord.name} (${savedRecord.record_type}) was added.`
      );
      onRecordCountChange?.(savedRecord.hosted_zone_id, 1);
      if (page !== 1) {
        setPage(1);
      } else {
        void fetchRecords(1);
      }
    } else {
      toast.success(
        "DNS record updated",
        `Saved changes to ${savedRecord.name} (${savedRecord.record_type}).`
      );
      setRecords((prev) =>
        prev.map((item) => (item.id === savedRecord.id ? savedRecord : item))
      );
      void fetchRecords();
    }
  };

  const handleConfirmDelete = async () => {
    if (!recordToDelete) {
      return;
    }

    const targetRecord = recordToDelete;
    const targetZoneId = zone.id;
    const shouldStepBack = records.length === 1 && page > 1;
    const previousPage = page;

    setIsDeleting(true);
    try {
      await deleteDnsRecord(targetZoneId, targetRecord.id);
      if (!isMountedRef.current || activeZoneIdRef.current !== targetZoneId) {
        return;
      }

      setRecordToDelete(null);
      toast.success(
        "DNS record deleted",
        `Removed ${targetRecord.name} (${targetRecord.record_type}).`
      );
      onRecordCountChange?.(targetZoneId, -1);

      if (shouldStepBack) {
        setPage(previousPage - 1);
      } else {
        void fetchRecords();
      }
    } catch (error: unknown) {
      if (!isMountedRef.current || activeZoneIdRef.current !== targetZoneId) {
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Failed to delete DNS record", error.message);
      } else {
        toast.error(
          "Failed to delete DNS record",
          "Check your connection and try again."
        );
      }
    } finally {
      if (isMountedRef.current && activeZoneIdRef.current === targetZoneId) {
        setIsDeleting(false);
      }
    }
  };

  const hasActiveFilters = Boolean(debouncedSearch || recordTypeFilter);

  return (
    <section aria-label="Records" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#16191f]">
            Records ({zone.record_count})
          </h2>
          <p className="text-xs text-[#545b64]">
            Manage DNS resource record sets for{" "}
            <span className="font-mono font-medium text-[#16191f]">
              {zone.name}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            disabled={isLoading}
            aria-label="Refresh DNS records"
            onClick={() => void fetchRecords()}
          >
            Refresh
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() =>
              setFormModalState({ isOpen: true, mode: "create", record: null })
            }
          >
            Create record
          </Button>
        </div>
      </div>

      {/* Search & type filter toolbar */}
      <div className="flex flex-col gap-3 rounded border border-[#d5dbdb] bg-white p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label
            htmlFor="dns-records-search"
            className="mb-1.5 block text-xs font-semibold text-[#16191f]"
          >
            Find records
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687078]"
              aria-hidden="true"
            />
            <input
              id="dns-records-search"
              type="search"
              value={searchInput}
              placeholder="Search by record name, value, or comment (use @ for apex)"
              onChange={(event) => {
                setSearchInput(event.target.value);
                setPage(1);
              }}
              className="block w-full rounded border border-[#879596] bg-white py-2 pr-9 pl-9 text-sm text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear record search"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="w-full sm:w-48">
          <Select
            label="Record type"
            name="record_type_filter"
            options={RECORD_TYPE_FILTER_OPTIONS}
            value={recordTypeFilter}
            onChange={(event) => {
              const value = event.target.value;
              setRecordTypeFilter(
                (SUPPORTED_DNS_RECORD_TYPES as readonly string[]).includes(value)
                  ? (value as DnsRecordType)
                  : ""
              );
              setPage(1);
            }}
          />
        </div>

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={handleClearFilters}
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      {errorMessage ? (
        <ErrorState
          title="Could not load DNS records"
          message={errorMessage}
          onRetry={() => void fetchRecords()}
        />
      ) : (
        <>
          <DnsRecordsTable
            records={records}
            isLoading={isLoading}
            sortBy={sortBy}
            sortOrder={sortOrder}
            hasActiveFilters={hasActiveFilters}
            onSort={handleSort}
            onEdit={(record) =>
              setFormModalState({ isOpen: true, mode: "edit", record })
            }
            onDelete={(record) => setRecordToDelete(record)}
            onCreateClick={() =>
              setFormModalState({ isOpen: true, mode: "create", record: null })
            }
            onClearFilters={handleClearFilters}
          />

          {!isLoading && total > 0 ? (
            <DnsRecordsPagination
              page={page}
              pageSize={pageSize}
              total={total}
              totalPages={totalPages}
              isLoading={isLoading}
              onPageChange={(nextPage) => setPage(nextPage)}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          ) : null}
        </>
      )}

      <DnsRecordFormModal
        key={`${zone.id}-${formModalState.mode}-${formModalState.record?.id ?? "new"}`}
        isOpen={formModalState.isOpen}
        mode={formModalState.mode}
        zoneId={zone.id}
        zoneName={zone.name}
        initialRecord={formModalState.record}
        onClose={() =>
          setFormModalState({ isOpen: false, mode: "create", record: null })
        }
        onSuccess={handleFormSuccess}
        onUnauthorized={() => void refreshSession()}
      />

      <ConfirmDialog
        isOpen={recordToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setRecordToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete DNS record"
        confirmLabel="Delete record"
        variant="danger"
        isLoading={isDeleting}
        message={
          recordToDelete ? (
            <p>
              Are you sure you want to permanently delete the{" "}
              <span className="font-semibold">{recordToDelete.record_type}</span>{" "}
              record for{" "}
              <span className="font-mono font-semibold">
                {recordToDelete.name}
              </span>
              ? This action cannot be undone.
            </p>
          ) : null
        }
      />
    </section>
  );
}
