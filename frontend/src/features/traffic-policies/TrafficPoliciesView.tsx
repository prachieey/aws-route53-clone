"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Info,
  RefreshCw,
  Search,
  Settings,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { OPEN_HELP_PANEL_EVENT } from "@/components/layout/ConsoleShell";
import {
  Badge,
  Breadcrumb,
  Button,
  ConfirmDialog,
  ErrorState,
  Modal,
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
  deleteTrafficPolicy,
  listTrafficPolicies,
} from "./traffic-policies-api";
import { TrafficPolicyFormModal } from "./TrafficPolicyFormModal";
import type {
  SortOrder,
  TrafficPolicy,
  TrafficPolicyRoutingType,
  TrafficPolicySortBy,
} from "./types";

const ROUTING_FILTER_OPTIONS = [
  { value: "", label: "All routing types" },
  { value: "weighted", label: "Weighted" },
  { value: "latency", label: "Latency" },
  { value: "failover", label: "Failover" },
  { value: "geolocation", label: "Geolocation" },
  { value: "geoproximity", label: "Geoproximity" },
] as const;

const ROUTING_LABELS: Record<TrafficPolicyRoutingType, string> = {
  weighted: "Weighted",
  latency: "Latency",
  failover: "Failover",
  geolocation: "Geolocation",
  geoproximity: "Geoproximity",
};

const POLICY_COLUMN_PREF_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Policy name", alwaysVisible: true },
  { key: "routing_type", label: "Routing type" },
  { key: "version", label: "Latest version" },
  { key: "endpoints", label: "Endpoints" },
  { key: "associated_records", label: "Associated records" },
  { key: "comment", label: "Comment" },
  { key: "id", label: "Policy ID" },
  { key: "created_at", label: "Created" },
];

const DEFAULT_VISIBLE_POLICY_COLUMNS = [
  "name",
  "routing_type",
  "version",
  "associated_records",
  "comment",
  "id",
  "created_at",
] as const;

const PREFS_STORAGE_KEY = "route53_table_prefs_traffic_policies";
const DEFAULT_PREFS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: DEFAULT_VISIBLE_POLICY_COLUMNS,
};

const SORTABLE_KEYS = new Set<string>([
  "name",
  "routing_type",
  "version",
  "created_at",
  "updated_at",
]);

function isSortableKey(value: string): value is TrafficPolicySortBy {
  return SORTABLE_KEYS.has(value);
}

export function TrafficPoliciesView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const { preferences, setPreferences } = usePersistedTablePreferences(
    PREFS_STORAGE_KEY,
    DEFAULT_PREFS,
    DEFAULT_VISIBLE_POLICY_COLUMNS
  );

  const [policies, setPolicies] = useState<TrafficPolicy[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailPolicy, setDetailPolicy] = useState<TrafficPolicy | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [routingFilter, setRoutingFilter] = useState<
    TrafficPolicyRoutingType | ""
  >("");
  const [sortBy, setSortBy] = useState<TrafficPolicySortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    policy: TrafficPolicy | null;
  }>({ isOpen: false, mode: "create", policy: null });
  const [policyToDelete, setPolicyToDelete] = useState<TrafficPolicy | null>(
    null
  );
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

  const fetchPolicies = useCallback(
    async (overridePage?: number) => {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const targetPage = overridePage ?? page;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const res = await listTrafficPolicies({
          search: debouncedSearch || undefined,
          routing_type: routingFilter || undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
          page: targetPage,
          page_size: preferences.pageSize,
        });
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setPolicies(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
        setSelectedId((prev) =>
          prev && res.items.some((item) => item.id === prev) ? prev : null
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
          setErrorMessage("Unable to load traffic policies. Please try again.");
        }
      } finally {
        if (isMountedRef.current && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      debouncedSearch,
      routingFilter,
      sortBy,
      sortOrder,
      page,
      preferences.pageSize,
      refreshSession,
    ]
  );

  useEffect(() => {
    void fetchPolicies();
  }, [fetchPolicies]);

  const selectedPolicy =
    policies.find((item) => item.id === selectedId) ?? null;

  const handleSort = (columnKey: TrafficPolicySortBy) => {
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
    setRoutingFilter("");
    setPage(1);
  };

  const handleFormSuccess = (saved: TrafficPolicy) => {
    const isCreate = formState.mode === "create";
    setFormState({ isOpen: false, mode: "create", policy: null });
    if (isCreate) {
      toast.success("Traffic policy created", `${saved.name} (v${saved.version}).`);
      if (page !== 1) {
        setPage(1);
      } else {
        void fetchPolicies(1);
      }
    } else {
      toast.success("Traffic policy updated", `${saved.name} (v${saved.version}).`);
      setDetailPolicy((prev) => (prev?.id === saved.id ? saved : prev));
      void fetchPolicies();
    }
  };

  const handleConfirmDelete = async () => {
    if (!policyToDelete) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteTrafficPolicy(policyToDelete.id);
      const deletedName = policyToDelete.name;
      const shouldStepBack = policies.length === 1 && page > 1;
      setPolicyToDelete(null);
      setDetailPolicy((prev) =>
        prev?.id === policyToDelete.id ? null : prev
      );
      toast.success("Traffic policy deleted", `Removed ${deletedName}.`);
      if (shouldStepBack) {
        setPage(page - 1);
      } else {
        void fetchPolicies();
      }
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        toast.error("Failed to delete traffic policy", error.message);
      } else {
        toast.error("Failed to delete traffic policy", "Please try again.");
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const allColumns: TableColumn<TrafficPolicy>[] = [
    {
      key: "select",
      header: "",
      widthClassName: "w-10",
      align: "center",
      render: (policy) => (
        <input
          type="radio"
          name="selected-traffic-policy"
          aria-label={`Select ${policy.name}`}
          checked={selectedId === policy.id}
          onChange={() => setSelectedId(policy.id)}
          className="h-3.5 w-3.5 cursor-pointer accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Policy name",
      sortable: true,
      render: (policy) => (
        <button
          type="button"
          onClick={() => setDetailPolicy(policy)}
          className="text-left text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
        >
          {policy.name}
        </button>
      ),
    },
    {
      key: "routing_type",
      header: "Routing type",
      sortable: true,
      render: (policy) => (
        <Badge variant="info">{ROUTING_LABELS[policy.routing_type]}</Badge>
      ),
    },
    {
      key: "version",
      header: "Latest version",
      sortable: true,
      align: "right",
      render: (policy) => (
        <span className="font-mono text-[12px] font-semibold text-[#16191f]">
          v{policy.version}
        </span>
      ),
    },
    {
      key: "endpoints",
      header: "Endpoints",
      render: (policy) => (
        <span className="tabular-nums text-[13px] text-[#16191f]">
          {policy.endpoints.length}
        </span>
      ),
    },
    {
      key: "associated_records",
      header: "Associated records",
      render: (policy) =>
        policy.associated_records.length > 0 ? (
          <span className="text-[12px] text-[#16191f]">
            {policy.associated_records.join(", ")}
          </span>
        ) : (
          <span className="text-[12px] text-[#687078]">None</span>
        ),
    },
    {
      key: "comment",
      header: "Comment",
      render: (policy) =>
        policy.comment ? (
          <span className="line-clamp-1 max-w-xs text-[13px] text-[#16191f]">
            {policy.comment}
          </span>
        ) : (
          <span className="text-[13px] text-[#687078]">-</span>
        ),
    },
    {
      key: "id",
      header: "Policy ID",
      render: (policy) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {policy.id}
        </span>
      ),
    },
    {
      key: "created_at",
      header: "Created",
      sortable: true,
      render: (policy) => (
        <span className="whitespace-nowrap text-[12px] text-[#545b64]">
          {formatTimestamp(policy.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (policy) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            aria-label={`Edit ${policy.name}`}
            onClick={() =>
              setFormState({ isOpen: true, mode: "edit", policy })
            }
            className="font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${policy.name}`}
            onClick={() => setPolicyToDelete(policy)}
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

  const hasActiveFilters = Boolean(debouncedSearch || routingFilter);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[
          { label: "Route 53", href: "/" },
          { label: "Traffic Policies" },
        ]}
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
          <strong>Simulated console module:</strong> Traffic policies,
          versions, and endpoint routing rules are persisted locally in SQLite
          and do not configure live AWS Route 53 Traffic Flow.
        </span>
      </div>

      {errorMessage ? (
        <ErrorState
          title="Could not load traffic policies"
          message={errorMessage}
          onRetry={() => void fetchPolicies()}
        />
      ) : null}

      <section className="awsui-container overflow-hidden">
        <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 max-w-[580px]">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-[20px] leading-6 font-bold tracking-[-0.015em] text-[#16191f]">
                Traffic policies ({total})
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
              Manage weighted, latency, failover, geolocation, and geoproximity
              routing policies and versions.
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
              aria-label="Refresh traffic policies"
              title="Refresh traffic policies"
              onClick={() => void fetchPolicies()}
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!selectedPolicy}
              onClick={() => {
                if (selectedPolicy) {
                  setFormState({
                    isOpen: true,
                    mode: "edit",
                    policy: selectedPolicy,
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
              disabled={!selectedPolicy}
              onClick={() => {
                if (selectedPolicy) {
                  setPolicyToDelete(selectedPolicy);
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
                setFormState({ isOpen: true, mode: "create", policy: null })
              }
            >
              Create traffic policy
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-[360px]">
              <label htmlFor="traffic-policies-search" className="sr-only">
                Find traffic policies
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                aria-hidden="true"
              />
              <input
                id="traffic-policies-search"
                type="search"
                value={searchInput}
                placeholder="Search by policy name, comment, or ID"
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

            <div className="flex items-center gap-2">
              <label
                htmlFor="traffic-policies-type-filter"
                className="whitespace-nowrap text-[12px] font-semibold text-[#545b64]"
              >
                Routing type
              </label>
              <div className="w-44">
                <Select
                  id="traffic-policies-type-filter"
                  options={ROUTING_FILTER_OPTIONS}
                  value={routingFilter}
                  onChange={(event) => {
                    const val = event.target.value;
                    setRoutingFilter(
                      val in ROUTING_LABELS
                        ? (val as TrafficPolicyRoutingType)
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
                  aria-label="Previous traffic policies page (top)"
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
                  aria-label="Next traffic policies page (top)"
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
              aria-label="Traffic policies table preferences"
              title="Preferences"
              className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!errorMessage ? (
          <>
            <Table<TrafficPolicy>
              embedded
              density={preferences.density}
              wrapLines={preferences.wrapLines}
              caption="Traffic policies"
              columns={columns}
              data={policies}
              rowKey={(item) => item.id}
              isRowSelected={(item) => selectedId === item.id}
              isLoading={isLoading}
              loadingLabel="Loading traffic policies..."
              sortBy={sortBy}
              sortDirection={sortOrder}
              onSort={(key) => {
                if (isSortableKey(key)) {
                  handleSort(key);
                }
              }}
              emptyTitle={
                hasActiveFilters
                  ? "No matching traffic policies"
                  : "No traffic policies yet"
              }
              emptyDescription={
                hasActiveFilters
                  ? "No traffic policies matched your search or routing type filter."
                  : "Create a simulated traffic policy to manage weighted, latency, failover, geolocation, or geoproximity routing."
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
                        policy: null,
                      })
                    }
                  >
                    Create traffic policy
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
                singularLabel="traffic policy"
                pluralLabel="traffic policies"
                navAriaLabel="Traffic policies pagination"
                pageSizeSelectId="traffic-policies-page-size"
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

      <TrafficPolicyFormModal
        isOpen={formState.isOpen}
        mode={formState.mode}
        initialPolicy={formState.policy}
        onClose={() =>
          setFormState({ isOpen: false, mode: "create", policy: null })
        }
        onSuccess={handleFormSuccess}
        onUnauthorized={() => void refreshSession()}
      />

      <Modal
        isOpen={detailPolicy !== null}
        onClose={() => setDetailPolicy(null)}
        title={detailPolicy ? detailPolicy.name : "Traffic policy"}
        description={
          detailPolicy
            ? `${ROUTING_LABELS[detailPolicy.routing_type]} routing · Version v${detailPolicy.version}`
            : undefined
        }
        size="lg"
        footer={
          detailPolicy ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const target = detailPolicy;
                  setDetailPolicy(null);
                  setFormState({ isOpen: true, mode: "edit", policy: target });
                }}
              >
                Edit policy
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => setDetailPolicy(null)}
              >
                Close
              </Button>
            </>
          ) : null
        }
      >
        {detailPolicy ? (
          <div className="space-y-4 text-[13px]">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-[12px] font-semibold text-[#545b64]">
                  Policy ID
                </dt>
                <dd className="mt-0.5 font-mono text-[12px] text-[#16191f]">
                  {detailPolicy.id}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-semibold text-[#545b64]">
                  Routing type
                </dt>
                <dd className="mt-0.5 text-[#16191f]">
                  {ROUTING_LABELS[detailPolicy.routing_type]}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-semibold text-[#545b64]">
                  Latest version
                </dt>
                <dd className="mt-0.5 font-mono text-[#16191f]">
                  v{detailPolicy.version}
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-[12px] font-bold text-[#545b64] uppercase">
                Endpoints ({detailPolicy.endpoints.length})
              </h3>
              {detailPolicy.endpoints.length === 0 ? (
                <p className="mt-1 text-[#687078]">No endpoints configured.</p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {detailPolicy.endpoints.map((ep, idx) => (
                    <li
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#eaeded] bg-[#fafafa] px-3 py-2 font-mono text-[12px]"
                    >
                      <span className="font-semibold text-[#16191f]">
                        {ep.target}
                      </span>
                      <span className="text-[#545b64]">
                        {ep.weight !== null && ep.weight !== undefined
                          ? `Weight: ${ep.weight}`
                          : null}
                        {ep.region ? `Region: ${ep.region}` : null}
                        {ep.failover_role ? `Role: ${ep.failover_role}` : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-[12px] font-bold text-[#545b64] uppercase">
                Associated DNS records ({detailPolicy.associated_records.length})
              </h3>
              {detailPolicy.associated_records.length === 0 ? (
                <p className="mt-1 text-[#687078]">None</p>
              ) : (
                <p className="mt-1 font-mono text-[12px] text-[#16191f]">
                  {detailPolicy.associated_records.join(", ")}
                </p>
              )}
            </div>

            {detailPolicy.comment ? (
              <div>
                <h3 className="text-[12px] font-bold text-[#545b64] uppercase">
                  Comment
                </h3>
                <p className="mt-1 text-[#16191f]">{detailPolicy.comment}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <TablePreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        title="Preferences"
        resourceLabel="traffic policies"
        columnOptions={POLICY_COLUMN_PREF_OPTIONS}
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
        isOpen={policyToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setPolicyToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete traffic policy"
        confirmLabel="Delete traffic policy"
        variant="danger"
        isLoading={isDeleting}
        message={
          policyToDelete ? (
            <p>
              Are you sure you want to delete traffic policy{" "}
              <span className="font-bold">{policyToDelete.name}</span> (
              <span className="font-mono text-[12px]">{policyToDelete.id}</span>
              )?
            </p>
          ) : null
        }
      />
    </div>
  );
}
