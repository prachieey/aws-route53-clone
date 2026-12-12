"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { OPEN_HELP_PANEL_EVENT } from "@/components/layout/ConsoleShell";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Select,
  TablePreferencesModal,
  usePersistedTablePreferences,
  useToast,
  type TableColumnPreferenceOption,
  type TablePreferencesValue,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import type { HostedZone } from "@/features/hosted-zones";
import { SHORTCUT_EVENTS } from "@/features/shortcuts";
import { BindImportModal } from "./BindImportModal";
import {
  bulkDeleteDnsRecords,
  deleteDnsRecord,
  exportHostedZone,
  listDnsRecords,
} from "./dns-records-api";
import { DnsRecordFormModal } from "./DnsRecordFormModal";
import { DnsRecordsPagination } from "./DnsRecordsPagination";
import { DnsRecordsTable } from "./DnsRecordsTable";
import type {
  BindImportResponse,
  DnsRecord,
  DnsRecordSortBy,
  DnsRecordType,
  ExportFormat,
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

const RECORD_COLUMN_PREF_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Record name", alwaysVisible: true },
  { key: "record_type", label: "Type" },
  { key: "routing_policy", label: "Routing policy" },
  { key: "values", label: "Value / Route traffic to" },
  { key: "ttl", label: "TTL (seconds)" },
];

const DEFAULT_VISIBLE_RECORD_COLUMNS = [
  "name",
  "record_type",
  "routing_policy",
  "values",
  "ttl",
] as const;

const DNS_RECORDS_PREFS_STORAGE_KEY = "route53_table_prefs_dns_records";

const DEFAULT_DNS_RECORD_PREFS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: DEFAULT_VISIBLE_RECORD_COLUMNS,
};

export function DnsRecordsSection({
  zone,
  onRecordCountChange,
}: DnsRecordsSectionProps) {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const { preferences, setPreferences } = usePersistedTablePreferences(
    DNS_RECORDS_PREFS_STORAGE_KEY,
    DEFAULT_DNS_RECORD_PREFS,
    DEFAULT_VISIBLE_RECORD_COLUMNS
  );
  const pageSize = preferences.pageSize;
  const tableDensity = preferences.density;
  const wrapLines = preferences.wrapLines;
  const visibleColumns = preferences.visibleColumns;

  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [recordTypeFilter, setRecordTypeFilter] = useState<DnsRecordType | "">(
    ""
  );
  const [sortBy, setSortBy] = useState<DnsRecordSortBy>("name");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [page, setPage] = useState(1);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    record: DnsRecord | null;
  }>({ isOpen: false, mode: "create", record: null });

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [recordToDelete, setRecordToDelete] = useState<DnsRecord | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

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
        const visibleIds = new Set(result.items.map((item) => item.id));
        setSelectedRecordIds((prev) =>
          prev.filter((id) => visibleIds.has(id))
        );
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

  // Global keyboard shortcuts for DNS Records section
  useEffect(() => {
    const onCreate = () =>
      setFormModalState({ isOpen: true, mode: "create", record: null });
    const onRefresh = () => {
      void fetchRecords();
    };
    const onImportBind = () => setIsImportOpen(true);

    window.addEventListener(SHORTCUT_EVENTS.CREATE, onCreate);
    window.addEventListener(SHORTCUT_EVENTS.REFRESH, onRefresh);
    window.addEventListener(SHORTCUT_EVENTS.IMPORT_BIND, onImportBind);
    return () => {
      window.removeEventListener(SHORTCUT_EVENTS.CREATE, onCreate);
      window.removeEventListener(SHORTCUT_EVENTS.REFRESH, onRefresh);
      window.removeEventListener(SHORTCUT_EVENTS.IMPORT_BIND, onImportBind);
    };
  }, [fetchRecords]);

  const selectedRecords = records.filter((item) =>
    selectedRecordIds.includes(item.id)
  );
  const singleSelectedRecord =
    selectedRecords.length === 1 ? selectedRecords[0] : null;

  const handleToggleRecord = (recordId: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(recordId)
        ? prev.filter((id) => id !== recordId)
        : [...prev, recordId]
    );
  };

  const handleToggleAllRecords = (checked: boolean) => {
    if (checked) {
      setSelectedRecordIds(records.map((rec) => rec.id));
    } else {
      setSelectedRecordIds([]);
    }
  };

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
      setSelectedRecordIds((prev) =>
        prev.filter((id) => id !== targetRecord.id)
      );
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

  const handleConfirmBulkDelete = async () => {
    if (selectedRecordIds.length === 0) {
      return;
    }

    const targetIds = [...selectedRecordIds];
    const targetZoneId = zone.id;
    const shouldStepBack =
      targetIds.length >= records.length && page > 1;
    const previousPage = page;

    setIsDeleting(true);
    try {
      const result = await bulkDeleteDnsRecords(targetZoneId, targetIds);
      if (!isMountedRef.current || activeZoneIdRef.current !== targetZoneId) {
        return;
      }

      setIsBulkDeleteOpen(false);
      setSelectedRecordIds([]);
      toast.success(
        "Bulk delete complete",
        `Deleted ${result.deleted_count} DNS ${
          result.deleted_count === 1 ? "record" : "records"
        }.`
      );
      if (result.deleted_count > 0) {
        onRecordCountChange?.(targetZoneId, -result.deleted_count);
      }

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
        toast.error("Bulk delete failed", error.message);
      } else {
        toast.error(
          "Bulk delete failed",
          "Check your connection and try again."
        );
      }
    } finally {
      if (isMountedRef.current && activeZoneIdRef.current === targetZoneId) {
        setIsDeleting(false);
      }
    }
  };

  const handleBindImported = (result: BindImportResponse) => {
    setIsImportOpen(false);
    toast.success(
      "BIND zone file imported",
      `Imported ${result.imported_count} ${
        result.imported_count === 1 ? "record" : "records"
      } into ${zone.name}.${
        result.conflict_count > 0
          ? ` Skipped ${result.conflict_count} conflicting.`
          : ""
      }`
    );
    if (result.imported_count > 0) {
      onRecordCountChange?.(zone.id, result.imported_count);
    }
    if (page !== 1) {
      setPage(1);
    } else {
      void fetchRecords(1);
    }
  };

  const handleBulkExport = async (format: ExportFormat) => {
    if (selectedRecordIds.length === 0) {
      return;
    }
    setIsExporting(true);
    try {
      const filename = await exportHostedZone(
        zone.id,
        zone.name,
        format,
        selectedRecordIds
      );
      toast.success(
        "Export downloaded",
        `Exported ${selectedRecordIds.length} selected ${
          selectedRecordIds.length === 1 ? "record" : "records"
        } to ${filename}.`
      );
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Export failed", error.message);
      } else {
        toast.error("Export failed", "Unable to download selected records.");
      }
    } finally {
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  const hasActiveFilters = Boolean(debouncedSearch || recordTypeFilter);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <section aria-label="Records" className="awsui-container overflow-hidden">
      {/* AWS Route 53 Hosted Zone Tabs Bar */}
      <div className="flex items-center gap-6 border-b border-[#eaeded] bg-white px-5 pt-2.5">
        <span className="border-b-2 border-[#0972d3] pb-2.5 text-[13px] font-bold text-[#0972d3]">
          Records
        </span>
      </div>

      {/* Seamless Cloudscape Table Header & Contextual Action Toolbar */}
      <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 max-w-[460px]">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[18px] leading-6 font-bold tracking-[-0.015em] text-[#16191f]">
              Records ({zone.record_count})
            </h2>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent(OPEN_HELP_PANEL_EVENT))
              }
              className="text-[12px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              Info
            </button>
          </div>
          <p className="mt-1 text-[13px] leading-5 text-[#545b64]">
            Manage DNS resource record sets for{" "}
            <span className="font-mono font-semibold text-[#16191f]">
              {zone.name}
            </span>
            .
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="px-2.5"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            disabled={isLoading}
            aria-label="Refresh DNS records"
            title="Refresh DNS records"
            onClick={() => void fetchRecords()}
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<Upload className="h-3.5 w-3.5" />}
            onClick={() => setIsImportOpen(true)}
          >
            Import zone file
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={!singleSelectedRecord}
            onClick={() => {
              if (singleSelectedRecord) {
                setFormModalState({
                  isOpen: true,
                  mode: "edit",
                  record: singleSelectedRecord,
                });
              }
            }}
          >
            Edit record
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={selectedRecords.length === 0}
            onClick={() => {
              if (singleSelectedRecord) {
                setRecordToDelete(singleSelectedRecord);
              } else if (selectedRecords.length > 1) {
                setIsBulkDeleteOpen(true);
              }
            }}
          >
            {selectedRecords.length > 1
              ? `Delete records (${selectedRecords.length})`
              : "Delete record"}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() =>
              setFormModalState({ isOpen: true, mode: "create", record: null })
            }
          >
            Create record
          </Button>
        </div>
      </div>

      {/* Bulk Selection Action Strip */}
      {selectedRecords.length > 0 ? (
        <div
          role="region"
          aria-label="Bulk selection actions"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0972d3] bg-[#f2f8fd] px-4 py-2 text-[12px]"
        >
          <span className="font-bold text-[#16191f]">
            {selectedRecords.length}{" "}
            {selectedRecords.length === 1 ? "record" : "records"} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              loading={isExporting}
              onClick={() => void handleBulkExport("json")}
            >
              Export selected (JSON)
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              loading={isExporting}
              onClick={() => void handleBulkExport("bind")}
            >
              Export selected (BIND)
            </Button>
            <button
              type="button"
              onClick={() => setSelectedRecordIds([])}
              className="ml-1 font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
            >
              Clear selection
            </button>
          </div>
        </div>
      ) : null}

      {/* Compact Inline Search, Record Type Filter + Top-Right Pagination & Preferences Gear */}
      <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-[440px]">
            <label htmlFor="dns-records-search" className="sr-only">
              Find records
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
              aria-hidden="true"
            />
            <input
              id="dns-records-search"
              type="search"
              value={searchInput}
              placeholder="Find records by name, value, or comment (@ for apex)"
              onChange={(event) => {
                setSearchInput(event.target.value);
                setPage(1);
              }}
              className="block h-[32px] w-full rounded-[8px] border border-[#879596] bg-white py-1 pr-8 pl-9 text-[13px] text-[#16191f] placeholder:italic placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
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
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="dns-records-type-filter"
              className="whitespace-nowrap text-[12px] font-semibold text-[#545b64]"
            >
              Record type
            </label>
            <div className="w-40">
              <Select
                id="dns-records-type-filter"
                name="record_type_filter"
                options={RECORD_TYPE_FILTER_OPTIONS}
                value={recordTypeFilter}
                onChange={(event) => {
                  const value = event.target.value;
                  setRecordTypeFilter(
                    (SUPPORTED_DNS_RECORD_TYPES as readonly string[]).includes(
                      value
                    )
                      ? (value as DnsRecordType)
                      : ""
                  );
                  setPage(1);
                }}
              />
            </div>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="self-start text-[12px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline sm:self-center"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end lg:self-center">
          {!isLoading && total > 0 ? (
            <div className="flex items-center gap-1 text-[13px] text-[#414d5c]">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                aria-label="Previous records page (top)"
                className="rounded p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-[20px] text-center font-bold tabular-nums text-[#16191f]">
                {page}
              </span>
              {effectiveTotalPages > 1 ? (
                <span className="text-[12px] text-[#545b64]">
                  / {effectiveTotalPages}
                </span>
              ) : null}
              <button
                type="button"
                disabled={page >= effectiveTotalPages}
                onClick={() => setPage(page + 1)}
                aria-label="Next records page (top)"
                className="rounded p-1 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <div className="h-4 w-px bg-[#d5dbdb]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setIsPreferencesOpen(true)}
            aria-label="DNS records table preferences"
            title="Preferences"
            className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div className="p-4">
          <ErrorState
            title="Could not load DNS records"
            message={errorMessage}
            onRetry={() => void fetchRecords()}
          />
        </div>
      ) : (
        <>
          <DnsRecordsTable
            records={records}
            isLoading={isLoading}
            selectedRecordIds={selectedRecordIds}
            sortBy={sortBy}
            sortOrder={sortOrder}
            hasActiveFilters={hasActiveFilters}
            density={tableDensity}
            wrapLines={wrapLines}
            visibleColumns={visibleColumns}
            onToggleRecord={handleToggleRecord}
            onToggleAllRecords={handleToggleAllRecords}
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
                setPreferences({ ...preferences, pageSize: nextSize });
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

      <BindImportModal
        key={`bind-import-${zone.id}-${isImportOpen ? "open" : "closed"}`}
        isOpen={isImportOpen}
        zoneId={zone.id}
        zoneName={zone.name}
        onClose={() => setIsImportOpen(false)}
        onImported={handleBindImported}
        onUnauthorized={() => void refreshSession()}
      />

      <TablePreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        title="Preferences"
        resourceLabel="records"
        columnOptions={RECORD_COLUMN_PREF_OPTIONS}
        value={preferences}
        defaultValue={DEFAULT_DNS_RECORD_PREFS}
        onConfirm={(next) => {
          if (next.pageSize !== pageSize) {
            setPage(1);
          }
          setPreferences(next);
        }}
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
              <span className="font-bold">{recordToDelete.record_type}</span>{" "}
              record for{" "}
              <span className="font-mono font-bold">
                {recordToDelete.name}
              </span>
              ? This action cannot be undone.
            </p>
          ) : null
        }
      />

      <ConfirmDialog
        isOpen={isBulkDeleteOpen}
        onClose={() => {
          if (!isDeleting) {
            setIsBulkDeleteOpen(false);
          }
        }}
        onConfirm={() => void handleConfirmBulkDelete()}
        title={`Delete ${selectedRecords.length} DNS records`}
        confirmLabel={`Delete ${selectedRecords.length} records`}
        variant="danger"
        isLoading={isDeleting}
        message={
          <div className="space-y-2.5">
            <p>
              Are you sure you want to permanently delete{" "}
              <span className="font-bold">{selectedRecords.length}</span>{" "}
              selected DNS records from{" "}
              <span className="font-mono font-bold">{zone.name}</span>? This
              action cannot be undone.
            </p>
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-[8px] border border-[#eaeded] bg-[#fafafa] p-3 font-mono text-[12px] text-[#16191f]">
              {selectedRecords.slice(0, 10).map((rec) => (
                <li key={rec.id} className="flex items-center justify-between">
                  <span className="truncate">{rec.name}</span>
                  <span className="ml-2 shrink-0 font-bold">
                    {rec.record_type}
                  </span>
                </li>
              ))}
              {selectedRecords.length > 10 ? (
                <li className="text-[#545b64]">
                  ...and {selectedRecords.length - 10} more records
                </li>
              ) : null}
            </ul>
          </div>
        }
      />
    </section>
  );
}
