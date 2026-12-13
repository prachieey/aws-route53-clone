"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Info, RefreshCw, Search, X } from "lucide-react";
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
  useToast,
  type TableColumn,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import {
  deleteResolverEndpoint,
  deleteResolverRule,
  listResolverEndpoints,
  listResolverRules,
} from "./resolver-api";
import { ResolverEndpointFormModal } from "./ResolverEndpointFormModal";
import { ResolverRuleFormModal } from "./ResolverRuleFormModal";
import type {
  ResolverDirection,
  ResolverEndpoint,
  ResolverEndpointSortBy,
  ResolverRule,
  ResolverRuleSortBy,
  ResolverRuleType,
  SortOrder,
} from "./types";

type ResolverTab = "endpoints" | "rules";

const DIRECTION_FILTER_OPTIONS = [
  { value: "", label: "All directions" },
  { value: "INBOUND", label: "Inbound" },
  { value: "OUTBOUND", label: "Outbound" },
] as const;

const RULE_TYPE_FILTER_OPTIONS = [
  { value: "", label: "All rule types" },
  { value: "FORWARD", label: "Forward" },
  { value: "SYSTEM", label: "System" },
  { value: "RECURSIVE", label: "Recursive" },
] as const;

export function ResolverView() {
  const { refreshSession } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<ResolverTab>("endpoints");

  // Endpoints state
  const [endpoints, setEndpoints] = useState<ResolverEndpoint[]>([]);
  const [epTotal, setEpTotal] = useState(0);
  const [epTotalPages, setEpTotalPages] = useState(0);
  const [epLoading, setEpLoading] = useState(true);
  const [epError, setEpError] = useState<string | null>(null);
  const [epSearchInput, setEpSearchInput] = useState("");
  const [epSearch, setEpSearch] = useState("");
  const [epDirection, setEpDirection] = useState<ResolverDirection | "">("");
  const [epSortBy, setEpSortBy] = useState<ResolverEndpointSortBy>("created_at");
  const [epSortOrder, setEpSortOrder] = useState<SortOrder>("desc");
  const [epPage, setEpPage] = useState(1);
  const [epPageSize, setEpPageSize] = useState(20);
  const [epModal, setEpModal] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    endpoint: ResolverEndpoint | null;
  }>({ isOpen: false, mode: "create", endpoint: null });
  const [epToDelete, setEpToDelete] = useState<ResolverEndpoint | null>(null);

  // Rules state
  const [rules, setRules] = useState<ResolverRule[]>([]);
  const [ruleTotal, setRuleTotal] = useState(0);
  const [ruleTotalPages, setRuleTotalPages] = useState(0);
  const [ruleLoading, setRuleLoading] = useState(true);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleSearchInput, setRuleSearchInput] = useState("");
  const [ruleSearch, setRuleSearch] = useState("");
  const [ruleType, setRuleType] = useState<ResolverRuleType | "">("");
  const [ruleSortBy, setRuleSortBy] = useState<ResolverRuleSortBy>("created_at");
  const [ruleSortOrder, setRuleSortOrder] = useState<SortOrder>("desc");
  const [rulePage, setRulePage] = useState(1);
  const [rulePageSize, setRulePageSize] = useState(20);
  const [ruleModal, setRuleModal] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    rule: ResolverRule | null;
  }>({ isOpen: false, mode: "create", rule: null });
  const [ruleToDelete, setRuleToDelete] = useState<ResolverRule | null>(null);

  const [isDeleting, setIsDeleting] = useState(false);
  const isMountedRef = useRef(true);
  const epRequestSeqRef = useRef(0);
  const ruleRequestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      epRequestSeqRef.current += 1;
      ruleRequestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setEpSearch(epSearchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [epSearchInput]);

  useEffect(() => {
    const t = setTimeout(() => setRuleSearch(ruleSearchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [ruleSearchInput]);

  const fetchEndpoints = useCallback(async () => {
    epRequestSeqRef.current += 1;
    const seq = epRequestSeqRef.current;

    setEpLoading(true);
    setEpError(null);
    try {
      const res = await listResolverEndpoints({
        search: epSearch || undefined,
        direction: epDirection || undefined,
        sort_by: epSortBy,
        sort_order: epSortOrder,
        page: epPage,
        page_size: epPageSize,
      });
      if (!isMountedRef.current || seq !== epRequestSeqRef.current) {
        return;
      }
      setEndpoints(res.items);
      setEpTotal(res.total);
      setEpTotalPages(res.total_pages);
    } catch (error: unknown) {
      if (!isMountedRef.current || seq !== epRequestSeqRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
        return;
      }
      setEpError(
        error instanceof ApiError
          ? error.message
          : "Unable to load resolver endpoints."
      );
    } finally {
      if (isMountedRef.current && seq === epRequestSeqRef.current) {
        setEpLoading(false);
      }
    }
  }, [
    epSearch,
    epDirection,
    epSortBy,
    epSortOrder,
    epPage,
    epPageSize,
    refreshSession,
  ]);

  const fetchRules = useCallback(async () => {
    ruleRequestSeqRef.current += 1;
    const seq = ruleRequestSeqRef.current;

    setRuleLoading(true);
    setRuleError(null);
    try {
      const res = await listResolverRules({
        search: ruleSearch || undefined,
        rule_type: ruleType || undefined,
        sort_by: ruleSortBy,
        sort_order: ruleSortOrder,
        page: rulePage,
        page_size: rulePageSize,
      });
      if (!isMountedRef.current || seq !== ruleRequestSeqRef.current) {
        return;
      }
      setRules(res.items);
      setRuleTotal(res.total);
      setRuleTotalPages(res.total_pages);
    } catch (error: unknown) {
      if (!isMountedRef.current || seq !== ruleRequestSeqRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
        return;
      }
      setRuleError(
        error instanceof ApiError
          ? error.message
          : "Unable to load resolver rules."
      );
    } finally {
      if (isMountedRef.current && seq === ruleRequestSeqRef.current) {
        setRuleLoading(false);
      }
    }
  }, [
    ruleSearch,
    ruleType,
    ruleSortBy,
    ruleSortOrder,
    rulePage,
    rulePageSize,
    refreshSession,
  ]);

  useEffect(() => {
    void fetchEndpoints();
  }, [fetchEndpoints]);

  useEffect(() => {
    void fetchRules();
  }, [fetchRules]);

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      if (epToDelete) {
        await deleteResolverEndpoint(epToDelete.id);
        toast.success("Endpoint deleted", `Removed ${epToDelete.name}.`);
        setEpToDelete(null);
        void fetchEndpoints();
        void fetchRules();
      } else if (ruleToDelete) {
        await deleteResolverRule(ruleToDelete.id);
        toast.success("Rule deleted", `Removed ${ruleToDelete.name}.`);
        setRuleToDelete(null);
        void fetchRules();
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
        return;
      }
      toast.error(
        "Delete failed",
        error instanceof ApiError ? error.message : "Please try again."
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const endpointNameMap = new Map(endpoints.map((ep) => [ep.id, ep.name]));

  const endpointColumns: TableColumn<ResolverEndpoint>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (ep) => (
        <span className="font-semibold text-[#16191f]">{ep.name}</span>
      ),
    },
    {
      key: "id",
      header: "Endpoint ID",
      render: (ep) => (
        <span className="font-mono text-[12px] text-[#16191f]">{ep.id}</span>
      ),
    },
    {
      key: "direction",
      header: "Direction",
      sortable: true,
      render: (ep) => (
        <Badge variant="info">
          {ep.direction === "INBOUND" ? "Inbound" : "Outbound"}
        </Badge>
      ),
    },
    {
      key: "vpc_id",
      header: "VPC ID",
      sortable: true,
      render: (ep) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {ep.vpc_id}
        </span>
      ),
    },
    {
      key: "ip_addresses",
      header: "IP addresses",
      render: (ep) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {ep.ip_addresses.length > 0 ? ep.ip_addresses.join(", ") : "-"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (ep) => (
        <Badge
          variant={
            ep.status === "OPERATIONAL"
              ? "success"
              : ep.status === "CREATING"
                ? "warning"
                : "danger"
          }
        >
          {ep.status}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (ep) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            aria-label={`Edit ${ep.name}`}
            onClick={() =>
              setEpModal({ isOpen: true, mode: "edit", endpoint: ep })
            }
            className="font-semibold text-[#0972d3] hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${ep.name}`}
            onClick={() => setEpToDelete(ep)}
            className="font-semibold text-[#d13212] hover:underline"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  const ruleColumns: TableColumn<ResolverRule>[] = [
    {
      key: "name",
      header: "Rule name",
      sortable: true,
      render: (rule) => (
        <span className="font-semibold text-[#16191f]">{rule.name}</span>
      ),
    },
    {
      key: "domain_name",
      header: "Domain name",
      sortable: true,
      render: (rule) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {rule.domain_name}
        </span>
      ),
    },
    {
      key: "rule_type",
      header: "Rule type",
      sortable: true,
      render: (rule) => <Badge variant="info">{rule.rule_type}</Badge>,
    },
    {
      key: "endpoint",
      header: "Outbound endpoint",
      render: (rule) =>
        rule.resolver_endpoint_id ? (
          <span className="font-mono text-[12px] text-[#16191f]">
            {endpointNameMap.get(rule.resolver_endpoint_id) ??
              rule.resolver_endpoint_id}
          </span>
        ) : (
          <span className="text-[12px] text-[#687078]">-</span>
        ),
    },
    {
      key: "target_ips",
      header: "Target IPs",
      render: (rule) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {rule.target_ips.length > 0 ? rule.target_ips.join(", ") : "-"}
        </span>
      ),
    },
    {
      key: "associated_vpcs",
      header: "Associated VPCs",
      render: (rule) => (
        <span className="font-mono text-[12px] text-[#16191f]">
          {rule.associated_vpcs.length > 0
            ? rule.associated_vpcs.join(", ")
            : "None"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (rule) => (
        <Badge variant={rule.status === "COMPLETE" ? "success" : "danger"}>
          {rule.status}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (rule) => (
        <div className="inline-flex items-center justify-end gap-3 text-[12px]">
          <button
            type="button"
            aria-label={`Edit ${rule.name}`}
            onClick={() =>
              setRuleModal({ isOpen: true, mode: "edit", rule })
            }
            className="font-semibold text-[#0972d3] hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            aria-label={`Delete ${rule.name}`}
            onClick={() => setRuleToDelete(rule)}
            className="font-semibold text-[#d13212] hover:underline"
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <Breadcrumb
        items={[{ label: "Route 53", href: "/" }, { label: "Resolver" }]}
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
          <strong>Simulated console module:</strong> Resolver endpoints,
          forwarding rules, and VPC associations are simulated and persisted in
          SQLite without live VPC network interfaces.
        </span>
      </div>

      {/* Cloudscape Tabs */}
      <div
        role="tablist"
        aria-label="Resolver sections"
        className="flex gap-1 border-b border-[#d5dbdb]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "endpoints"}
          onClick={() => setActiveTab("endpoints")}
          className={`border-b-2 px-4 py-2 text-[13px] font-bold transition-colors ${
            activeTab === "endpoints"
              ? "border-[#0972d3] text-[#0972d3]"
              : "border-transparent text-[#545b64] hover:text-[#16191f]"
          }`}
        >
          Resolver endpoints ({epTotal})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "rules"}
          onClick={() => setActiveTab("rules")}
          className={`border-b-2 px-4 py-2 text-[13px] font-bold transition-colors ${
            activeTab === "rules"
              ? "border-[#0972d3] text-[#0972d3]"
              : "border-transparent text-[#545b64] hover:text-[#16191f]"
          }`}
        >
          Rules &amp; VPC associations ({ruleTotal})
        </button>
      </div>

      {activeTab === "endpoints" ? (
        <>
          {epError ? (
            <ErrorState
              title="Could not load resolver endpoints"
              message={epError}
              onRetry={() => void fetchEndpoints()}
            />
          ) : null}

          <section className="awsui-container overflow-hidden">
            <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
              <div>
                <div className="flex items-baseline gap-2">
                  <h1 className="text-[20px] leading-6 font-bold text-[#16191f]">
                    Resolver endpoints ({epTotal})
                  </h1>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent(OPEN_HELP_PANEL_EVENT)
                      )
                    }
                    className="text-[12px] font-bold text-[#0972d3] hover:underline"
                  >
                    Info
                  </button>
                </div>
                <p className="mt-1 text-[13px] text-[#545b64]">
                  Manage simulated inbound and outbound VPC DNS resolver
                  endpoints.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="px-2.5"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  disabled={epLoading}
                  aria-label="Refresh resolver endpoints"
                  onClick={() => void fetchEndpoints()}
                />
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() =>
                    setEpModal({
                      isOpen: true,
                      mode: "create",
                      endpoint: null,
                    })
                  }
                >
                  Create endpoint
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:max-w-[340px]">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Find resolver endpoints"
                  value={epSearchInput}
                  placeholder="Search by name, VPC ID, or endpoint ID"
                  onChange={(e) => {
                    setEpSearchInput(e.target.value);
                    setEpPage(1);
                  }}
                  className="block h-[32px] w-full rounded-[8px] border border-[#879596] bg-white py-1 pr-8 pl-9 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                />
                {epSearchInput ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setEpSearchInput("");
                      setEpSearch("");
                      setEpPage(1);
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#545b64]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="w-40">
                <Select
                  aria-label="Direction filter"
                  options={DIRECTION_FILTER_OPTIONS}
                  value={epDirection}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEpDirection(
                      v === "INBOUND" || v === "OUTBOUND" ? v : ""
                    );
                    setEpPage(1);
                  }}
                />
              </div>
            </div>

            {!epError ? (
              <>
                <Table<ResolverEndpoint>
                  embedded
                  caption="Resolver endpoints"
                  columns={endpointColumns}
                  data={endpoints}
                  rowKey={(ep) => ep.id}
                  isLoading={epLoading}
                  loadingLabel="Loading resolver endpoints..."
                  sortBy={epSortBy}
                  sortDirection={epSortOrder}
                  onSort={(key) => {
                    const valid = new Set([
                      "name",
                      "direction",
                      "vpc_id",
                      "status",
                      "created_at",
                    ]);
                    if (valid.has(key)) {
                      setEpPage(1);
                      if (epSortBy === key) {
                        setEpSortOrder((p) => (p === "asc" ? "desc" : "asc"));
                      } else {
                        setEpSortBy(key as ResolverEndpointSortBy);
                        setEpSortOrder("asc");
                      }
                    }
                  }}
                  emptyTitle="No resolver endpoints yet"
                  emptyDescription="Create an inbound or outbound resolver endpoint."
                  emptyAction={
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() =>
                        setEpModal({
                          isOpen: true,
                          mode: "create",
                          endpoint: null,
                        })
                      }
                    >
                      Create endpoint
                    </Button>
                  }
                />
                {!epLoading && epTotal > 0 ? (
                  <TablePagination
                    page={epPage}
                    pageSize={epPageSize}
                    total={epTotal}
                    totalPages={epTotalPages}
                    isLoading={epLoading}
                    singularLabel="endpoint"
                    pluralLabel="endpoints"
                    navAriaLabel="Endpoints pagination"
                    pageSizeSelectId="resolver-ep-page-size"
                    previousAriaLabel="Previous page"
                    nextAriaLabel="Next page"
                    onPageChange={setEpPage}
                    onPageSizeChange={(s) => {
                      setEpPageSize(s);
                      setEpPage(1);
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </section>
        </>
      ) : (
        <>
          {ruleError ? (
            <ErrorState
              title="Could not load resolver rules"
              message={ruleError}
              onRetry={() => void fetchRules()}
            />
          ) : null}

          <section className="awsui-container overflow-hidden">
            <div className="flex flex-col gap-3 bg-white px-5 pt-4 pb-3 xl:flex-row xl:items-start xl:justify-between">
              <div>
                <h1 className="text-[20px] leading-6 font-bold text-[#16191f]">
                  Resolver rules ({ruleTotal})
                </h1>
                <p className="mt-1 text-[13px] text-[#545b64]">
                  Manage simulated DNS forwarding rules and associated VPCs.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="px-2.5"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  disabled={ruleLoading}
                  aria-label="Refresh resolver rules"
                  onClick={() => void fetchRules()}
                />
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() =>
                    setRuleModal({ isOpen: true, mode: "create", rule: null })
                  }
                >
                  Create rule
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 border-b border-[#eaeded] bg-white px-5 pb-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:max-w-[340px]">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#545b64]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Find resolver rules"
                  value={ruleSearchInput}
                  placeholder="Search by rule name, domain, or ID"
                  onChange={(e) => {
                    setRuleSearchInput(e.target.value);
                    setRulePage(1);
                  }}
                  className="block h-[32px] w-full rounded-[8px] border border-[#879596] bg-white py-1 pr-8 pl-9 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                />
                {ruleSearchInput ? (
                  <button
                    type="button"
                    aria-label="Clear rule search"
                    onClick={() => {
                      setRuleSearchInput("");
                      setRuleSearch("");
                      setRulePage(1);
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#545b64]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="w-40">
                <Select
                  aria-label="Rule type filter"
                  options={RULE_TYPE_FILTER_OPTIONS}
                  value={ruleType}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRuleType(
                      v === "FORWARD" || v === "SYSTEM" || v === "RECURSIVE"
                        ? v
                        : ""
                    );
                    setRulePage(1);
                  }}
                />
              </div>
            </div>

            {!ruleError ? (
              <>
                <Table<ResolverRule>
                  embedded
                  caption="Resolver rules"
                  columns={ruleColumns}
                  data={rules}
                  rowKey={(r) => r.id}
                  isLoading={ruleLoading}
                  loadingLabel="Loading resolver rules..."
                  sortBy={ruleSortBy}
                  sortDirection={ruleSortOrder}
                  onSort={(key) => {
                    const valid = new Set([
                      "name",
                      "domain_name",
                      "rule_type",
                      "status",
                      "created_at",
                    ]);
                    if (valid.has(key)) {
                      setRulePage(1);
                      if (ruleSortBy === key) {
                        setRuleSortOrder((p) => (p === "asc" ? "desc" : "asc"));
                      } else {
                        setRuleSortBy(key as ResolverRuleSortBy);
                        setRuleSortOrder("asc");
                      }
                    }
                  }}
                  emptyTitle="No resolver rules yet"
                  emptyDescription="Create a forwarding rule and associate it with VPCs."
                  emptyAction={
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() =>
                        setRuleModal({
                          isOpen: true,
                          mode: "create",
                          rule: null,
                        })
                      }
                    >
                      Create rule
                    </Button>
                  }
                />
                {!ruleLoading && ruleTotal > 0 ? (
                  <TablePagination
                    page={rulePage}
                    pageSize={rulePageSize}
                    total={ruleTotal}
                    totalPages={ruleTotalPages}
                    isLoading={ruleLoading}
                    singularLabel="rule"
                    pluralLabel="rules"
                    navAriaLabel="Rules pagination"
                    pageSizeSelectId="resolver-rule-page-size"
                    previousAriaLabel="Previous page"
                    nextAriaLabel="Next page"
                    onPageChange={setRulePage}
                    onPageSizeChange={(s) => {
                      setRulePageSize(s);
                      setRulePage(1);
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </section>
        </>
      )}

      <ResolverEndpointFormModal
        isOpen={epModal.isOpen}
        mode={epModal.mode}
        initialEndpoint={epModal.endpoint}
        onClose={() =>
          setEpModal({ isOpen: false, mode: "create", endpoint: null })
        }
        onSuccess={(saved) => {
          setEpModal({ isOpen: false, mode: "create", endpoint: null });
          toast.success(
            epModal.mode === "create"
              ? "Endpoint created"
              : "Endpoint updated",
            saved.name
          );
          void fetchEndpoints();
        }}
        onUnauthorized={() => void refreshSession()}
      />

      <ResolverRuleFormModal
        isOpen={ruleModal.isOpen}
        mode={ruleModal.mode}
        initialRule={ruleModal.rule}
        endpoints={endpoints}
        onClose={() =>
          setRuleModal({ isOpen: false, mode: "create", rule: null })
        }
        onSuccess={(saved) => {
          setRuleModal({ isOpen: false, mode: "create", rule: null });
          toast.success(
            ruleModal.mode === "create" ? "Rule created" : "Rule updated",
            saved.name
          );
          void fetchRules();
        }}
        onUnauthorized={() => void refreshSession()}
      />

      <ConfirmDialog
        isOpen={epToDelete !== null || ruleToDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setEpToDelete(null);
            setRuleToDelete(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={epToDelete ? "Delete resolver endpoint" : "Delete resolver rule"}
        confirmLabel="Delete"
        variant="danger"
        isLoading={isDeleting}
        message={
          epToDelete ? (
            <p>
              Delete resolver endpoint{" "}
              <span className="font-bold">{epToDelete.name}</span>?
            </p>
          ) : ruleToDelete ? (
            <p>
              Delete resolver rule{" "}
              <span className="font-bold">{ruleToDelete.name}</span>?
            </p>
          ) : null
        }
      />
    </div>
  );
}
