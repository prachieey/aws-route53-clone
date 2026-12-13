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
import { deleteProfile, listProfiles } from "./profiles-api";
import { ProfileDetailModal } from "./ProfileDetailModal";
import { ProfileFormModal } from "./ProfileFormModal";
import type {
  DnsProfile,
  ProfileSortBy,
  ProfileStatus,
  SortOrder,
} from "./types";

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "COMPLETE", label: "Complete" },
  { value: "FAILED", label: "Failed" },
] as const;

const COLUMN_PREF_OPTIONS: readonly TableColumnPreferenceOption[] = [
  { key: "name", label: "Name", alwaysVisible: true },
  { key: "id", label: "Profile ID" },
  { key: "association_count", label: "Associated resources" },
  { key: "status", label: "Status" },
  { key: "comment", label: "Comment" },
  { key: "created_at", label: "Created" },
];

const DEFAULT_VISIBLE_COLUMNS = [
  "name",
  "id",
  "association_count",
  "status",
  "comment",
  "created_at",
] as const;

const PREFS_STORAGE_KEY = "route53_table_prefs_profiles";
const DEFAULT_PREFS: TablePreferencesValue = {
  pageSize: 20,
  density: "comfortable",
  wrapLines: true,
  visibleColumns: DEFAULT_VISIBLE_COLUMNS,
};

const SORTABLE_KEYS = new Set<string>([
  "name",
  "status",
  "created_at",
  "updated_at",
]);

function isSortableKey(value: string): value is ProfileSortBy {
  return SORTABLE_KEYS.has(value);
}

export function ProfilesView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const { preferences, setPreferences } = usePersistedTablePreferences(
    PREFS_STORAGE_KEY,
    DEFAULT_PREFS,
    DEFAULT_VISIBLE_COLUMNS
  );

  const [profiles, setProfiles] = useState<DnsProfile[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailProfileId, setDetailProfileId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProfileStatus | "">("");
  const [sortBy, setSortBy] = useState<ProfileSortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    profile: DnsProfile | null;
  }>({ isOpen: false, mode: "create", profile: null });
  const [profileToDelete, setProfileToDelete] = useState<DnsProfile | null>(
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
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchProfiles = useCallback(
    async (overridePage?: number) => {
      requestSeqRef.current += 1;
      const seq = requestSeqRef.current;
      const targetPage = overridePage ?? page;

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const res = await listProfiles({
          search: debouncedSearch || undefined,
          status: statusFilter || undefined,
          sort_by: sortBy,
          sort_order: sortOrder,
          page: targetPage,
          page_size: preferences.pageSize,
        });
        if (!isMountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setProfiles(res.items);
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
          setErrorMessage("Unable to load profiles. Please try again.");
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
      sortBy,
      sortOrder,
      page,
      preferences.pageSize,
      refreshSession,
    ]
  );

  useEffect(() => {
    void fetchProfiles();
  }, [fetchProfiles]);

  const selectedProfile =
    profiles.find((item) => item.id === selectedId) ?? null;
  const detailProfile =
    profiles.find((item) => item.id === detailProfileId) ?? null;

  const handleSort = (columnKey: ProfileSortBy) => {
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
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!profileToDelete) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteProfile(profileToDelete.id);
      const deletedName = profileToDelete.name;
      const shouldStepBack = profiles.length === 1 && page > 1;
      setProfileToDelete(null);
      if (detailProfileId === profileToDelete.id) {
        setDetailProfileId(null);
      }
      toast.success("Profile deleted", `Removed ${deletedName}.`);
      if (shouldStepBack) {
        setPage(page - 1);
      } else {
        void fetchProfiles();
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
        return;
      }
      toast.error(
        "Failed to delete profile",
        error instanceof ApiError ? error.message : "Please try again."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const allColumns: TableColumn<DnsProfile>[] = [
    {
      key: "select",
      header: "",
      widthClassName: "w-10",
      align: "center",
      render: (p) => (
        <input
          type="radio"
          name="selected-profile"
          aria-label={`Select ${p.name}`}
          checked={selectedId === p.id}
          onChange={() => setSelectedId(p.id)}
          className="h-3.5 w-3.5 cursor-pointer accent-[#0972d3]"
        />
      ),
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (p) => (
        <button
          type="button"
          onClick={() => setDetailProfileId(p.id)}
          className="text-left text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          {p.name}
        </button>
      ),
    },
    {
      key: "id",
      header: "Profile ID",
      render: (p) => (
        <span className="font-mono text-[12px] text-[#16191f]">{p.id}</span>
      ),
    },
    {
      key: "association_count",
      header: "Associated resources",
      align: "right",
      render: (p) => (
        <button
          type="button"
          onClick={() => setDetailProfileId(p.id)}
          className="tabular-nums text-[13px] font-semibold text-[#0972d3] hover:underline"
        >
          {p.association_count}
        </button>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (p) => (
        <Badge variant={p.status === "COMPLETE" ? "success" : "danger"}>
          {p.status}
        </Badge>
      ),
    },
    {
      key: "comment",
      header: "Comment",
      render: (p) =>
        p.comment ? (
          <span className="line-clamp-1 max-w-xs text-[13px] text-[#16191f]">
            {p.comment}
          </span>
        ) : (
          <span className="text-[13px] text-[#687078]">-</span>
        ),
    },
    {
      key: "created_at",
      header: "Created",
      sortable: true,
      render: (p) => (
        <span className="whitespace-nowrap text-[12px] text-[#545b64]">
          {formatTimestamp(p.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            aria-label={`Manage associations for ${p.name}`}
            onClick={() => setDetailProfileId(p.id)}
            className="font-semibold text-[#0972d3] hover:underline"
          >
            Associations
          </button>
          <button
            type="button"
            aria-label={`Edit ${p.name}`}
            onClick={() =>
              setFormState({ isOpen: true, mode: "edit", profile: p })
            }
            className="font-semibold text-[#0972d3] hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${p.name}`}
            onClick={() => setProfileToDelete(p)}
            className="font-semibold text-[#d13212] hover:underline"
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

  const hasActiveFilters = Boolean(debouncedSearch || statusFilter);
  const effectiveTotalPages = Math.max(1, totalPages);

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[{ label: "Route 53", href: "/" }, { label: "Profiles" }]}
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
          <strong>Simulated console module:</strong> DNS Profiles and resource
          associations (VPCs, private hosted zones, resolver rules, firewall
          rule groups) are simulated and persisted in SQLite.
        </span>
      </div>

      {errorMessage ? (
        <ErrorState
          title="Could not load profiles"
          message={errorMessage}
          onRetry={() => void fetchProfiles()}
        />
      ) : null}

      <section className="awsui-container overflow-hidden">
        <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0 max-w-[580px]">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-[20px] leading-6 font-bold tracking-[-0.015em] text-[#16191f]">
                Profiles ({total})
              </h1>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent(OPEN_HELP_PANEL_EVENT))
                }
                className="text-[12px] font-bold text-[#0972d3] hover:underline"
              >
                Info
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-5 text-[#545b64]">
              Group private hosted zone associations, resolver rules, and DNS
              firewall rule groups across VPCs.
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
              aria-label="Refresh profiles"
              onClick={() => void fetchProfiles()}
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!selectedProfile}
              onClick={() => {
                if (selectedProfile) {
                  setFormState({
                    isOpen: true,
                    mode: "edit",
                    profile: selectedProfile,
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
              disabled={!selectedProfile}
              onClick={() => {
                if (selectedProfile) {
                  setProfileToDelete(selectedProfile);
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
                setFormState({ isOpen: true, mode: "create", profile: null })
              }
            >
              Create profile
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-[340px]">
              <label htmlFor="profiles-search" className="sr-only">
                Find profiles
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                aria-hidden="true"
              />
              <input
                id="profiles-search"
                type="search"
                value={searchInput}
                placeholder="Search by profile name, comment, or ID"
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setPage(1);
                }}
                className="block h-[32px] w-full rounded-[8px] border border-[#879596] bg-white py-1 pr-8 pl-9 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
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
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#545b64]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="w-40">
              <Select
                aria-label="Status filter"
                options={STATUS_FILTER_OPTIONS}
                value={statusFilter}
                onChange={(e) => {
                  const v = e.target.value;
                  setStatusFilter(
                    v === "COMPLETE" || v === "FAILED" ? v : ""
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
                  aria-label="Previous profiles page (top)"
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
                  aria-label="Next profiles page (top)"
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
              aria-label="Profiles table preferences"
              title="Preferences"
              className="rounded-[6px] p-1.5 text-[#414d5c] hover:bg-[#f2f3f3]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!errorMessage ? (
          <>
            <Table<DnsProfile>
              embedded
              density={preferences.density}
              wrapLines={preferences.wrapLines}
              caption="Profiles"
              columns={columns}
              data={profiles}
              rowKey={(p) => p.id}
              isRowSelected={(p) => selectedId === p.id}
              isLoading={isLoading}
              loadingLabel="Loading profiles..."
              sortBy={sortBy}
              sortDirection={sortOrder}
              onSort={(key) => {
                if (isSortableKey(key)) {
                  handleSort(key);
                }
              }}
              emptyTitle={
                hasActiveFilters ? "No matching profiles" : "No profiles yet"
              }
              emptyDescription={
                hasActiveFilters
                  ? "No profiles matched your current search or status filter."
                  : "Create a DNS Profile to manage simulated resource associations."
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
                        profile: null,
                      })
                    }
                  >
                    Create profile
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
                singularLabel="profile"
                pluralLabel="profiles"
                navAriaLabel="Profiles pagination"
                pageSizeSelectId="profiles-page-size"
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

      <ProfileFormModal
        isOpen={formState.isOpen}
        mode={formState.mode}
        initialProfile={formState.profile}
        onClose={() =>
          setFormState({ isOpen: false, mode: "create", profile: null })
        }
        onSuccess={(saved) => {
          const isCreate = formState.mode === "create";
          setFormState({ isOpen: false, mode: "create", profile: null });
          toast.success(
            isCreate ? "Profile created" : "Profile updated",
            saved.name
          );
          void fetchProfiles(isCreate ? 1 : undefined);
        }}
        onUnauthorized={() => void refreshSession()}
      />

      <ProfileDetailModal
        profile={detailProfile}
        onClose={() => setDetailProfileId(null)}
        onUpdated={() => void fetchProfiles()}
        onUnauthorized={() => void refreshSession()}
      />

      <TablePreferencesModal
        isOpen={isPreferencesOpen}
        onClose={() => setIsPreferencesOpen(false)}
        title="Preferences"
        resourceLabel="profiles"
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
        isOpen={profileToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setProfileToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete profile"
        confirmLabel="Delete profile"
        variant="danger"
        isLoading={isDeleting}
        message={
          profileToDelete ? (
            <p>
              Are you sure you want to delete profile{" "}
              <span className="font-bold">{profileToDelete.name}</span> (
              <span className="font-mono text-[12px]">
                {profileToDelete.id}
              </span>
              )?
            </p>
          ) : null
        }
      />
    </div>
  );
}
