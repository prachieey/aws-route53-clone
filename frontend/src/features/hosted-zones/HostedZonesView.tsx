"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  FileCode2,
  FileJson,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import {
  Breadcrumb,
  Button,
  ConfirmDialog,
  Dropdown,
  ErrorState,
  Select,
  useToast,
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

export function HostedZonesView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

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
  const [pageSize, setPageSize] = useState(20);

  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    zone: HostedZone | null;
  }>({ isOpen: false, mode: "create", zone: null });

  const [zoneToDelete, setZoneToDelete] = useState<HostedZone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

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
  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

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
      <section className="awsui-container">
        {/* Table Header Bar */}
        <div className="flex flex-col gap-3 rounded-t-[4px] border-b border-[#eaeded] bg-[#fafafa] px-4 py-3.5 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <h1 className="text-[18px] leading-6 font-bold tracking-[-0.01em] text-[#16191f]">
              Hosted zones ({total})
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-[#545b64]">
              A hosted zone is a container for records, and records contain
              information about how you want to route traffic for a specific
              domain and its subdomains.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              disabled={isLoading}
              aria-label="Refresh hosted zones"
              onClick={() => void fetchZones()}
            >
              Refresh
            </Button>
            <Dropdown
              disabled={!selectedZone || isExporting}
              triggerAriaLabel="Export selected hosted zone"
              triggerClassName="h-[32px] rounded-[3px] border border-[#545b64] bg-white px-3.5 text-[13px] font-bold text-[#16191f] hover:bg-[#fafafa] hover:border-[#16191f]"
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

        {/* AWS Table Filter & Compact Count Strip */}
        <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-[380px]">
              <label htmlFor="hosted-zones-search" className="sr-only">
                Find hosted zones
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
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
                className="block h-[32px] w-full rounded-[3px] border border-[#879596] bg-white py-1 pr-8 pl-8 text-[13px] text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-1 focus:ring-[#0972d3]"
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

          {!isLoading && total > 0 ? (
            <div className="flex items-center gap-2 text-[12px] text-[#545b64]">
              <span className="tabular-nums">
                {startItem}&ndash;{endItem} of {total}
              </span>
            </div>
          ) : null}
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
                  setPageSize(nextSize);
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
              <p className="rounded-[3px] border border-[#d13212] bg-[#fdf3f1] p-2.5 text-[12px] text-[#16191f]">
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
