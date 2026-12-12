"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Search,
  Settings,
  X,
  XCircle,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { OPEN_HELP_PANEL_EVENT } from "@/components/layout/ConsoleShell";
import {
  Badge,
  Breadcrumb,
  Button,
  ConfirmDialog,
  ErrorState,
  Select,
  Table,
  TablePagination,
  TablePreferencesModal,
  usePersistedTablePreferences,
  useToast,
  type TableColumn,
  type TableColumnPreferenceOption,
  type TablePreferencesValue,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import { formatTimestamp } from "@/features/hosted-zones";
import {
  deleteHealthCheck,
  getHealthChecksSummary,
  listHealthChecks,
  updateHealthCheck,
} from "./health-checks-api";
import { HealthCheckFormModal } from "./HealthCheckFormModal";
import type {
  HealthCheck,
  HealthCheckProtocol,
  HealthCheckSortBy,
  HealthCheckStatus,
  HealthCheckSummary,
  SortOrder,
} from "./types";

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "healthy", label: "Healthy" },
  { value: "unhealthy", label: "Unhealthy" },
  { value: "impaired", label: "Impaired" },
] as const;

const PROTOCOL_FILTER_OPTIONS = [
  { value: "", label: "All protocols" },
  { value: "HTTPS", label: "HTTPS" },
  { value: "HTTP", label: "HTTP" },
  { value: "TCP", label: "TCP" },
] as const;

const COLUMN_PREF_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Name", alwaysVisible: true },
  { key: "status", label: "Status" },
  { key: "protocol", label: "Protocol" },
  { key: "endpoint", label: "Endpoint" },
  { key: "interval_seconds", label: "Interval" },
  { key: "id", label: "Health check ID" },
  { key: "last_checked_at", label: "Last checked" },
];

const DEFAULT_VISIBLE_COLUMNS = [
  "name",
  "status",
  "protocol",
  "endpoint",
  "interval_seconds",
  "id",
  "last_checked_at",
] as const;

const PREFS_STORAGE_KEY = "route53_table_prefs_health_checks";
const DEFAULT_PREFS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: DEFAULT_VISIBLE_COLUMNS,
};

const SORTABLE_KEYS = new Set<string>([
  "name",
  "protocol",
  "status",
  "interval_seconds",
  "created_at",
  "updated_at",
]);

function isSortableKey(value: string): value is HealthCheckSortBy {
  return SORTABLE_KEYS.has(value);
}

function StatusBadge({ status }: { status: HealthCheckStatus }) {
  if (status === "healthy") {
    return <Badge variant="success">Healthy</Badge>;
  }
  if (status === "unhealthy") {
    return <Badge variant="danger">Unhealthy</Badge>;
  }
  return <Badge variant="warning">Impaired</Badge>;
}

export function HealthChecksView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const { preferences, setPreferences } = usePersistedTablePreferences(
    PREFS_STORAGE_KEY,
    DEFAULT_PREFS,
    DEFAULT_VISIBLE_COLUMNS
  );

  const [checks, setChecks] = useState<HealthCheck[]>([]);
  const [summary, setSummary] = useState<HealthCheckSummary>({
    total: 0,
    healthy: 0,
    unhealthy: 0,
    impaired: 0,
  });
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<HealthCheckStatus | "">("");
  const [protocolFilter, setProtocolFilter] = useState<
    HealthCheckProtocol | ""
  >("");
  const [sortBy, setSortBy] = useState<HealthCheckSortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    check: HealthCheck | null;
  }>({ isOpen: false, mode: "create", check: null });
  const [checkToDelete, setCheckToDelete] = useState<HealthCheck | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false);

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
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchChecks = useCallback(
    async (overridePage?: number) => {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const targetPage = overridePage ?? page;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const [listRes, summaryRes] = await Promise.all([
          listHealthChecks({
            search: debouncedSearch || undefined,
            status: statusFilter || undefined,
            protocol: protocolFilter || undefined,
            sort_by: sortBy,
            sort_order: sortOrder,
            page: targetPage,
            page_size: preferences.pageSize,
          }),
          getHealthChecksSummary(),
        ]);

        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }

        setChecks(listRes.items);
        setTotal(listRes.total);
        setTotalPages(listRes.total_pages);
        setSummary(summaryRes);
        setSelectedId((prev) =>
          prev && listRes.items.some((item) => item.id === prev) ? prev : null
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
          setErrorMessage("Unable to load health checks. Please try again.");
        }
      } finally {
        if (isMountedRef.current && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      debouncedSearch,
      statusFilter,
      protocolFilter,
      sortBy,
      sortOrder,
      page,
      preferences.pageSize,
      refreshSession,
    ]
  );

  useEffect(() => {
    void fetchChecks();
  }, [fetchChecks]);

  const selectedCheck = checks.find((item) => item.id === selectedId) ?? null;

  const handleSort = (columnKey: HealthCheckSortBy) => {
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
    setStatusFilter("");
    setProtocolFilter("");
    setPage(1);
  };

  const handleToggleSimulatedStatus = async (hc: HealthCheck) => {
    const nextStatus: HealthCheckStatus =
      hc.status === "healthy" ? "unhealthy" : "healthy";
    setTogglingId(hc.id);
    try {
      const updated = await updateHealthCheck(hc.id, { status: nextStatus });
      toast.info(
        "Simulated status updated",
        `${updated.name} is now ${updated.status}.`
      );
      void fetchChecks();
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Failed to update status", error.message);
      } else {
        toast.error("Failed to update status", "Please try again.");
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleFormSuccess = (saved: HealthCheck) => {
    const isCreate = formState.mode === "create";
    setFormState({ isOpen: false, mode: "create", check: null });
    if (isCreate) {
      toast.success("Health check created", `${saved.name} (${saved.id}).`);
      if (page !== 1) {
        setPage(1);
      } else {
        void fetchChecks(1);
      }
    } else {
      toast.success("Health check updated", `Saved changes to ${saved.name}.`);
      void fetchChecks();
    }
  };

  const handleConfirmDelete = async () => {
    if (!checkToDelete) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteHealthCheck(checkToDelete.id);
      const deletedName = checkToDelete.name;
      const shouldStepBack = checks.length === 1 && page > 1;
      setCheckToDelete(null);
      toast.success("Health check deleted", `Removed ${deletedName}.`);
      if (shouldStepBack) {
        setPage(page - 1);
      } else {
        void fetchChecks();
      }
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Failed to delete health check", error.message);
      } else {
        toast.error("Failed to delete health check", "Please try again.");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const allColumns: TableColumn<HealthCheck>[] = [
    {
      key: "select",
      header: "",
      widthClassName: "w-10",
      align: "center",
      render: (hc) => (
        <input
          type="radio"
          name="selected-health-check"
          aria-label={`Select ${hc.name}`}
          checked={selectedId === hc.id}
          onChange={() => setSelectedId(hc.id)}
          className="h-3.5 w-3.5 cursor-pointer accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (hc) => (
        <div>
          <p className="text-[13px] font-semibold text-[#16191f]">{hc.name}</p>
          {hc.comment ? (
            <p className="line-clamp-1 text-[11px] text-[#545b64]">
              {hc.comment}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (hc) => <StatusBadge status={hc.status} />,
    },
    {
      key: "protocol",
      header: "Protocol",
      sortable: true,
      render: (hc) => (
        <span className="font-mono text-[12px] font-semibold text-[#16191f]">
          {hc.protocol}
        </span>
      ),
    },
    {
      key: "endpoint",
      header: "Endpoint",
      render: (hc) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {hc.endpoint}:{hc.port}
          {hc.protocol !== "TCP" ? hc.path : ""}
        </span>
      ),
    },
    {
      key: "interval_seconds",
      header: "Interval",
      sortable: true,
      align: "right",
      render: (hc) => (
        <span className="tabular-nums text-[12px] text-[#16191f]">
          {hc.interval_seconds}s (x{hc.failure_threshold})
        </span>
      ),
    },
    {
      key: "id",
      header: "Health check ID",
      render: (hc) => (
        <span className="font-mono text-[12px] text-[#16191f]">{hc.id}</span>
      ),
    },
    {
      key: "last_checked_at",
      header: "Last checked",
      render: (hc) => (
        <span className="whitespace-nowrap text-[12px] text-[#545b64]">
          {formatTimestamp(hc.last_checked_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (hc) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            disabled={togglingId === hc.id}
            aria-label={`Toggle status for ${hc.name}`}
            onClick={() => void handleToggleSimulatedStatus(hc)}
            className="font-semibold text-[#0972d3] hover:text-[#033160] hover:underline disabled:opacity-50"
          >
            {hc.status === "healthy" ? "Simulate fail" : "Mark healthy"}
          </button>
          <button
            type="button"
            aria-label={`Edit ${hc.name}`}
            onClick={() =>
              setFormState({ isOpen: true, mode: "edit", check: hc })
            }
            className="font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${hc.name}`}
            onClick={() => setCheckToDelete(hc)}
            className="font-semibold text-[#d13212] hover:text-[#99220a] hover:underline"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  const visibleSet = new Set(preferences.visibleColumns);
  const columns = allColumns.filter(
    (col) =>
      col.key === "select" ||
      col.key === "name" ||
      col.key === "actions" ||
      visibleSet.has(col.key)
  );

  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter || protocolFilter
  );
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[{ label: "Route 53", href: "/" }, { label: "Health Checks" }]}
      />

      <div
        role="status"
        className="flex items-start gap-2.5 rounded-[12px] border border-[#0972d3] bg-[#f2f8fd] px-4 py-2.5 text-[12px] text-[#16191f]"
      >
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-[#0972d3]"
          aria-hidden="true"
        />
        <span>
          <strong>Simulated console module:</strong> Health checks and
          healthy/unhealthy/impaired states are simulated and persisted in
          SQLite without external network probing.
        </span>
      </div>

      {/* Status Monitoring Dashboard Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="awsui-container px-4 py-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#545b64]">
            <span>Total health checks</span>
            <Activity className="h-4 w-4 text-[#0972d3]" aria-hidden="true" />
          </div>
          <p className="mt-1 text-[22px] font-bold tabular-nums text-[#16191f]">
            {summary.total}
          </p>
        </div>
        <div className="awsui-container px-4 py-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#545b64]">
            <span>Healthy</span>
            <CheckCircle2
              className="h-4 w-4 text-[#037f0c]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1 text-[22px] font-bold tabular-nums text-[#037f0c]">
            {summary.healthy}
          </p>
        </div>
        <div className="awsui-container px-4 py-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#545b64]">
            <span>Unhealthy</span>
            <XCircle className="h-4 w-4 text-[#d13212]" aria-hidden="true" />
          </div>
          <p className="mt-1 text-[22px] font-bold tabular-nums text-[#d13212]">
            {summary.unhealthy}
          </p>
        </div>
        <div className="awsui-container px-4 py-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#545b64]">
            <span>Impaired</span>
            <AlertTriangle
              className="h-4 w-4 text-[#8d6605]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1 text-[22px] font-bold tabular-nums text-[#8d6605]">
            {summary.impaired}
          </p>
        </div>
      </div>

      {errorMessage ? (
        <ErrorState
          title="Could not load health checks"
          message={errorMessage}
          onRetry={() => void fetchChecks()}
        />
      ) : null}

      <section className="awsui-container overflow-hidden">
        <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 max-w-[580px]">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-[20px] leading-6 font-bold tracking-[-0.015em] text-[#16191f]">
                Health checks ({total})
              </h1>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent(OPEN_HELP_PANEL_EVENT))
                }
                className="text-[12px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
              >
                Info
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-5 text-[#545b64]">
              Configure simulated endpoint health checks and monitor their
              availability status.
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
              aria-label="Refresh health checks"
              title="Refresh health checks"
              onClick={() => void fetchChecks()}
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!selectedCheck}
              onClick={() => {
                if (selectedCheck) {
                  setFormState({
                    isOpen: true,
                    mode: "edit",
                    check: selectedCheck,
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
              disabled={!selectedCheck}
              onClick={() => {
                if (selectedCheck) {
                  setCheckToDelete(selectedCheck);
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
                setFormState({ isOpen: true, mode: "create", check: null })
              }
            >
              Create health check
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-[320px]">
              <label htmlFor="health-checks-search" className="sr-only">
                Find health checks
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                aria-hidden="true"
              />
              <input
                id="health-checks-search"
                type="search"
                value={searchInput}
                placeholder="Search by name, endpoint, or ID"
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
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#545b64] hover:bg-[#f2f3f3]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                id="health-checks-status-filter"
                aria-label="Status filter"
                options={STATUS_FILTER_OPTIONS}
                value={statusFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setStatusFilter(
                    val === "healthy" ||
                      val === "unhealthy" ||
                      val === "impaired"
                      ? val
                      : ""
                  );
                  setPage(1);
                }}
              />
              <Select
                id="health-checks-protocol-filter"
                aria-label="Protocol filter"
                options={PROTOCOL_FILTER_OPTIONS}
                value={protocolFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setProtocolFilter(
                    val === "HTTP" || val === "HTTPS" || val === "TCP"
                      ? val
                      : ""
                  );
                  setPage(1);
                }}
              />
            </div>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="self-start text-[12px] font-semibold text-[#0972d3] hover:underline sm:self-center"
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
                  aria-label="Previous health checks page (top)"
                  className="rounded p-1 hover:bg-[#f2f3f3] disabled:opacity-40"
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
                  aria-label="Next health checks page (top)"
                  className="rounded p-1 hover:bg-[#f2f3f3] disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            <div className="h-4 w-px bg-[#d5dbdb]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setIsPreferencesOpen(true)}
              aria-label="Health checks table preferences"
              title="Preferences"
              className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!errorMessage ? (
          <>
            <Table<HealthCheck>
              embedded
              density={preferences.density}
              wrapLines={preferences.wrapLines}
              caption="Health checks"
              columns={columns}
              data={checks}
              rowKey={(item) => item.id}
              isRowSelected={(item) => selectedId === item.id}
              isLoading={isLoading}
              loadingLabel="Loading health checks..."
              sortBy={sortBy}
              sortDirection={sortOrder}
              onSort={(key) => {
                if (isSortableKey(key)) {
                  handleSort(key);
                }
              }}
              emptyTitle={
                hasActiveFilters
                  ? "No matching health checks"
                  : "No health checks yet"
              }
              emptyDescription={
                hasActiveFilters
                  ? "No health checks matched your search or status/protocol filters."
                  : "Create a simulated health check to monitor endpoint availability."
              }
              emptyAction={
                hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleClearFilters}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() =>
                      setFormState({
                        isOpen: true,
                        mode: "create",
                        check: null,
                      })
                    }
                  >
                    Create health check
                  </Button>
                )
              }
            />

            {!isLoading && total > 0 ? (
              <TablePagination
                page={page}
                pageSize={preferences.pageSize}
                total={total}
                totalPages={totalPages}
                isLoading={isLoading}
                singularLabel="health check"
                pluralLabel="health checks"
                navAriaLabel="Health checks pagination"
                pageSizeSelectId="health-checks-page-size"
                previousAriaLabel="Previous page"
                nextAriaLabel="Next page"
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

      <HealthCheckFormModal
        isOpen={formState.isOpen}
        mode={formState.mode}
        initialCheck={formState.check}
        onClose={() =>
          setFormState({ isOpen: false, mode: "create", check: null })
        }
        onSuccess={handleFormSuccess}
        onUnauthorized={() => void refreshSession()}
      />

      <TablePreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        title="Preferences"
        resourceLabel="health checks"
        columnOptions={COLUMN_PREF_OPTIONS}
        value={preferences}
        defaultValue={DEFAULT_PREFS}
        onConfirm={(next) => {
          if (next.pageSize !== preferences.pageSize) {
            setPage(1);
          }
          setPreferences(next);
        }}
      />

      <ConfirmDialog
        isOpen={checkToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setCheckToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete health check"
        confirmLabel="Delete health check"
        variant="danger"
        isLoading={isDeleting}
        message={
          checkToDelete ? (
            <p>
              Are you sure you want to delete health check{" "}
              <span className="font-bold">{checkToDelete.name}</span> (
              <span className="font-mono text-[12px]">{checkToDelete.id}</span>
              )?
            </p>
          ) : null
        }
      />
    </div>
  );
}
