"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  FileJson,
  RefreshCw,
  Search,
  Settings,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { OPEN_HELP_PANEL_EVENT } from "@/components/layout/ConsoleShell";
import {
  Breadcrumb,
  Button,
  ConfirmDialog,
  Dropdown,
  ErrorState,
  Select,
  TablePreferencesModal,
  usePersistedTablePreferences,
  useToast,
  type TableColumnPreferenceOption,
  type TablePreferencesValue,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import { exportHostedZone, type ExportFormat } from "@/features/dns-records";
import { SHORTCUT_EVENTS } from "@/features/shortcuts";
import { deleteHostedZone, listHostedZones } from "./hosted-zones-api";
import { HostedZoneFormModal } from "./HostedZoneFormModal";
import { HostedZonesPagination } from "./HostedZonesPagination";
import { HostedZonesTable } from "./HostedZonesTable";
import { formatRecordCountLabel } from "./formatters";
import type {
  HostedZone,
  HostedZoneSortBy,
  HostedZoneType,
  SortOrder,
} from "./types";

const TYPE_FILTER_OPTIONS = [
  { value: "", label: "All zone types" },
  { value: "public", label: "Public" },
  { value: "private", label: "Private" },
] as const;

const SEARCH_DEBOUNCE_MS = 250;

const ZONE_COLUMN_PREF_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Domain name", alwaysVisible: true },
  { key: "zone_type", label: "Type" },
  { key: "record_count", label: "Record count" },
  { key: "comment", label: "Description" },
  { key: "id", label: "Hosted zone ID" },
  { key: "created_at", label: "Created" },
];

const DEFAULT_VISIBLE_ZONE_COLUMNS = [
  "name",
  "zone_type",
  "record_count",
  "comment",
  "id",
  "created_at",
] as const;

const HOSTED_ZONES_PREFS_STORAGE_KEY = "route53_table_prefs_hosted_zones";

const DEFAULT_HOSTED_ZONE_PREFS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: DEFAULT_VISIBLE_ZONE_COLUMNS,
};

export function HostedZonesView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const { preferences, setPreferences } = usePersistedTablePreferences(
    HOSTED_ZONES_PREFS_STORAGE_KEY,
    DEFAULT_HOSTED_ZONE_PREFS,
    DEFAULT_VISIBLE_ZONE_COLUMNS
  );
  const pageSize = preferences.pageSize;
  const tableDensity = preferences.density;
  const wrapLines = preferences.wrapLines;
  const visibleColumns = preferences.visibleColumns;

  const [zones, setZones] = useState<HostedZone[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [zoneTypeFilter, setZoneTypeFilter] = useState<HostedZoneType | "">("");
  const [sortBy, setSortBy] = useState<HostedZoneSortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    zone: HostedZone | null;
  }>({ isOpen: false, mode: "create", zone: null });

  const [zoneToDelete, setZoneToDelete] = useState<HostedZone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") === "1") {
      setFormModalState({ isOpen: true, mode: "create", zone: null });
      params.delete("create");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, []);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);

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

  const fetchZones = useCallback(
    async (overridePage?: number) => {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const targetPage = overridePage ?? page;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const result = await listHostedZones({
          search: debouncedSearch || undefined,
          zone_type: zoneTypeFilter || undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
          page: targetPage,
          page_size: pageSize,
        });

        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }

        setZones(result.items);
        setTotal(result.total);
        setTotalPages(result.total_pages);
        setSelectedZoneId((prev) =>
          prev && result.items.some((item) => item.id === prev) ? prev : null
        );
        if (overridePage !== undefined) {
          setPage(overridePage);
        }
      } catch (error: unknown) {
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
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
            "Unable to load hosted zones. Check that the backend API is running and try again."
          );
        }
      } finally {
        if (isMountedRef.current && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      debouncedSearch,
      zoneTypeFilter,
      sortBy,
      sortOrder,
      page,
      pageSize,
      refreshSession,
    ]
  );

  useEffect(() => {
    void fetchZones();
  }, [fetchZones]);

  useEffect(() => {
    const onCreate = () =>
      setFormModalState({ isOpen: true, mode: "create", zone: null });
    const onRefresh = () => {
      void fetchZones();
    };
    window.addEventListener(SHORTCUT_EVENTS.CREATE, onCreate);
    window.addEventListener(SHORTCUT_EVENTS.REFRESH, onRefresh);
    return () => {
      window.removeEventListener(SHORTCUT_EVENTS.CREATE, onCreate);
      window.removeEventListener(SHORTCUT_EVENTS.REFRESH, onRefresh);
    };
  }, [fetchZones]);

  const selectedZone =
    zones.find((item) => item.id === selectedZoneId) ?? null;

  const handleSort = (columnKey: HostedZoneSortBy) => {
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
    setZoneTypeFilter("");
    setPage(1);
  };

  const handleFormSuccess = (savedZone: HostedZone) => {
    const isCreate = formModalState.mode === "create";
    setFormModalState({ isOpen: false, mode: "create", zone: null });

    if (isCreate) {
      toast.success(
        "Hosted zone created",
        `${savedZone.name} (${savedZone.id}) is ready.`
      );
      if (page !== 1) {
        setPage(1);
      } else {
        void fetchZones(1);
      }
    } else {
      toast.success(
        "Hosted zone updated",
        `Saved changes to ${savedZone.name}.`
      );
      setZones((prev) =>
        prev.map((item) => (item.id === savedZone.id ? savedZone : item))
      );
      void fetchZones();
    }
  };

  const handleExportSelected = async (format: ExportFormat) => {
    if (!selectedZone || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const filename = await exportHostedZone(
        selectedZone.id,
        selectedZone.name,
        format
      );
      toast.success(
        "Hosted zone exported",
        `Downloaded ${filename} (${format.toUpperCase()}).`
      );
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Export failed", error.message);
      } else {
        toast.error("Export failed", "Unable to export the selected zone.");
      }
    } finally {
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!zoneToDelete) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteHostedZone(zoneToDelete.id);
      const deletedId = zoneToDelete.id;
      const deletedName = zoneToDelete.name;
      const shouldStepBack = zones.length === 1 && page > 1;
      setZoneToDelete(null);
      setSelectedZoneId((prev) => (prev === deletedId ? null : prev));
      toast.success(
        "Hosted zone deleted",
        `Removed ${deletedName} and its DNS records.`
      );
      if (shouldStepBack) {
        setPage(page - 1);
      } else {
        void fetchZones();
      }
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Failed to delete hosted zone", error.message);
      } else {
        toast.error(
          "Failed to delete hosted zone",
          "Check your connection and try again."
        );
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyZoneId = async (zoneId: string) => {
    try {
      await navigator.clipboard.writeText(zoneId);
      toast.info("Copied hosted zone ID", zoneId);
    } catch {
      toast.info("Hosted zone ID", zoneId);
    }
  };

  const hasActiveFilters = Boolean(debouncedSearch || zoneTypeFilter);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[{ label: "Route 53", href: "/" }, { label: "Hosted Zones" }]}
      />

      {errorMessage ? (
        <ErrorState
          title="Could not load hosted zones"
          message={errorMessage}
          onRetry={() => void fetchZones()}
        />
      ) : null}

      {/* AWS Route 53 Hosted Zones Table Container */}
      <section className="awsui-container overflow-hidden">
        {/* Seamless Cloudscape Table Header Bar */}
        <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 max-w-[560px]">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-[20px] leading-6 font-bold tracking-[-0.015em] text-[#16191f]">
                Hosted zones ({total})
              </h1>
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
              A hosted zone is a container for records, and records contain
              information about how you want to route traffic for a specific
              domain and its subdomains.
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
              aria-label="Refresh hosted zones"
              title="Refresh hosted zones"
              onClick={() => void fetchZones()}
            />
            <Dropdown
              disabled={!selectedZone || isExporting}
              triggerAriaLabel="Export selected hosted zone"
              triggerClassName="h-[34px] rounded-[20px] border-[1.5px] border-[#0972d3] bg-white px-4 text-[13px] font-bold text-[#0972d3] hover:bg-[#f2f8fd] hover:border-[#033160] hover:text-[#033160] disabled:border-[#879596] disabled:text-[#545b64]"
              triggerLabel={
                <span className="inline-flex items-center gap-1.5">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isExporting ? "Exporting..." : "Export"}</span>
                </span>
              }
              items={[
                {
                  id: "export-json",
                  label: "Export as JSON (.json)",
                  icon: <FileJson className="h-3.5 w-3.5" />,
                  onSelect: () => {
                    void handleExportSelected("json");
                  },
                },
                {
                  id: "export-bind",
                  label: "Export as BIND (.zone)",
                  icon: <FileCode2 className="h-3.5 w-3.5" />,
                  onSelect: () => {
                    void handleExportSelected("bind");
                  },
                },
              ]}
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!selectedZone}
              onClick={() => {
                if (selectedZone) {
                  setFormModalState({
                    isOpen: true,
                    mode: "edit",
                    zone: selectedZone,
                  });
                }
              }}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!selectedZone}
              onClick={() => {
                if (selectedZone) {
                  setZoneToDelete(selectedZone);
                }
              }}
            >
              Delete
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() =>
                setFormModalState({ isOpen: true, mode: "create", zone: null })
              }
            >
              Create hosted zone
            </Button>
          </div>
        </div>

        {/* AWS Table Filter + Top-Right Inline Pagination & Preferences Gear */}
        <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-[380px]">
              <label htmlFor="hosted-zones-search" className="sr-only">
                Find hosted zones
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                aria-hidden="true"
              />
              <input
                id="hosted-zones-search"
                type="search"
                value={searchInput}
                placeholder="Search by domain name, description, or zone ID"
                onChange={(event) => {
                  setSearchInput(event.target.value);
                  setPage(1);
                }}
                className="block h-[32px] w-full rounded-[8px] border border-[#879596] bg-white py-1 pr-8 pl-9 text-[13px] text-[#16191f] placeholder:italic placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
              />
              {searchInput ? (
                <button
                  type="button"
                  aria-label="Clear search"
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
                htmlFor="hosted-zones-type-filter"
                className="whitespace-nowrap text-[12px] font-semibold text-[#545b64]"
              >
                Zone type
              </label>
              <div className="w-40">
                <Select
                  id="hosted-zones-type-filter"
                  name="zone_type_filter"
                  options={TYPE_FILTER_OPTIONS}
                  value={zoneTypeFilter}
                  onChange={(event) => {
                    const value = event.target.value;
                    setZoneTypeFilter(
                      value === "public" || value === "private" ? value : ""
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
                  aria-label="Previous hosted zones page (top)"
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
                  aria-label="Next hosted zones page (top)"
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
              aria-label="Hosted zones table preferences"
              title="Preferences"
              className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Embedded AWS Data Table */}
        {!errorMessage ? (
          <>
            <HostedZonesTable
              zones={zones}
              isLoading={isLoading}
              selectedZoneId={selectedZoneId}
              sortBy={sortBy}
              sortOrder={sortOrder}
              hasActiveFilters={hasActiveFilters}
              density={tableDensity}
              wrapLines={wrapLines}
              visibleColumns={visibleColumns}
              onSelectZone={(zoneId) =>
                setSelectedZoneId((prev) => (prev === zoneId ? null : zoneId))
              }
              onCopyZoneId={(zoneId) => void handleCopyZoneId(zoneId)}
              onSort={handleSort}
              onEdit={(zone) =>
                setFormModalState({ isOpen: true, mode: "edit", zone })
              }
              onDelete={(zone) => setZoneToDelete(zone)}
              onCreateClick={() =>
                setFormModalState({ isOpen: true, mode: "create", zone: null })
              }
              onClearFilters={handleClearFilters}
            />

            {!isLoading && total > 0 ? (
              <HostedZonesPagination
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
        ) : null}
      </section>

      <HostedZoneFormModal
        isOpen={formModalState.isOpen}
        mode={formModalState.mode}
        initialZone={formModalState.zone}
        onClose={() =>
          setFormModalState({ isOpen: false, mode: "create", zone: null })
        }
        onSuccess={handleFormSuccess}
        onUnauthorized={() => void refreshSession()}
      />

      <TablePreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        title="Preferences"
        resourceLabel="hosted zones"
        columnOptions={ZONE_COLUMN_PREF_OPTIONS}
        value={preferences}
        defaultValue={DEFAULT_HOSTED_ZONE_PREFS}
        onConfirm={(next) => {
          if (next.pageSize !== pageSize) {
            setPage(1);
          }
          setPreferences(next);
        }}
      />

      <ConfirmDialog
        isOpen={zoneToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setZoneToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete hosted zone"
        confirmLabel="Delete hosted zone"
        variant="danger"
        isLoading={isDeleting}
        message={
          zoneToDelete ? (
            <div className="space-y-3">
              <p>
                Are you sure you want to permanently delete{" "}
                <span className="font-bold">{zoneToDelete.name}</span> (
                <span className="font-mono text-[12px]">{zoneToDelete.id}</span>
                )?
              </p>
              <p className="rounded-[8px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] text-[#16191f]">
                <strong>Warning:</strong> All associated DNS records (
                {formatRecordCountLabel(zoneToDelete.record_count)}) in this
                hosted zone will also be permanently deleted. This action cannot
                be undone.
              </p>
            </div>
          ) : null
        }
      />
    </div>
  );
}
