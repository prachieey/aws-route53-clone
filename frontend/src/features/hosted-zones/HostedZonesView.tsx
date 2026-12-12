"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, Search, X } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { PageHeader } from "@/components/layout";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Select,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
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
    [debouncedSearch, zoneTypeFilter, sortBy, sortOrder, page, pageSize, refreshSession]
  );

  useEffect(() => {
    void fetchZones();
  }, [fetchZones]);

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
      toast.success("Hosted zone created", `${savedZone.name} (${savedZone.id}) is ready.`);
      if (page !== 1) {
        setPage(1);
      } else {
        void fetchZones(1);
      }
    } else {
      toast.success("Hosted zone updated", `Saved changes to ${savedZone.name}.`);
      setZones((prev) =>
        prev.map((item) => (item.id === savedZone.id ? savedZone : item))
      );
      void fetchZones();
    }
  };

  const handleConfirmDelete = async () => {
    if (!zoneToDelete) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteHostedZone(zoneToDelete.id);
      const deletedName = zoneToDelete.name;
      const shouldStepBack = zones.length === 1 && page > 1;
      setZoneToDelete(null);
      toast.success("Hosted zone deleted", `Removed ${deletedName} and its DNS records.`);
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

  const hasActiveFilters = Boolean(debouncedSearch || zoneTypeFilter);

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Hosted Zones" },
        ]}
        title={`Hosted zones (${total})`}
        description="A hosted zone is a container for records that define how you want to route traffic for a domain."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              disabled={isLoading}
              aria-label="Refresh hosted zones"
              onClick={() => void fetchZones()}
            >
              Refresh
            </Button>
            <Button
              type="button"
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() =>
                setFormModalState({ isOpen: true, mode: "create", zone: null })
              }
            >
              Create hosted zone
            </Button>
          </>
        }
      />

      {/* Search and filter toolbar */}
      <div className="flex flex-col gap-3 rounded border border-[#d5dbdb] bg-white p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label
            htmlFor="hosted-zones-search"
            className="mb-1.5 block text-xs font-semibold text-[#16191f]"
          >
            Find hosted zones
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687078]"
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
              className="block w-full rounded border border-[#879596] bg-white py-2 pr-9 pl-9 text-sm text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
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
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#545b64] hover:bg-[#f2f3f3] hover:text-[#16191f]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="w-full sm:w-48">
          <Select
            label="Zone type"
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
          title="Could not load hosted zones"
          message={errorMessage}
          onRetry={() => void fetchZones()}
        />
      ) : (
        <>
          <HostedZonesTable
            zones={zones}
            isLoading={isLoading}
            sortBy={sortBy}
            sortOrder={sortOrder}
            hasActiveFilters={hasActiveFilters}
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
      )}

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
            <div className="space-y-2">
              <p>
                Are you sure you want to permanently delete{" "}
                <span className="font-semibold">{zoneToDelete.name}</span> (
                <span className="font-mono text-xs">{zoneToDelete.id}</span>)?
              </p>
              <p className="rounded border border-[#d13212]/40 bg-[#fdf3f1] p-2.5 text-xs text-[#99220a]">
                Warning: All associated DNS records (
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
