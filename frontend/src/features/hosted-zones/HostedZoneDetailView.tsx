"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileJson,
  RefreshCw,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { PageHeader } from "@/components/layout";
import { OPEN_HELP_PANEL_EVENT } from "@/components/layout/ConsoleShell";
import {
  Button,
  ConfirmDialog,
  Dropdown,
  ErrorState,
  LoadingState,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
import {
  DnsRecordsSection,
  exportHostedZone,
  type ExportFormat,
} from "@/features/dns-records";
import { deleteHostedZone, getHostedZone } from "./hosted-zones-api";
import { HostedZoneFormModal } from "./HostedZoneFormModal";
import {
  formatRecordCountLabel,
  formatTimestamp,
  formatZoneTypeLabel,
} from "./formatters";
import type { HostedZone } from "./types";

export interface HostedZoneDetailViewProps {
  zoneId: string;
}

export function HostedZoneDetailView({ zoneId }: HostedZoneDetailViewProps) {
  const router = useRouter();
  const { refreshSession } = useAuth();
  const toast = useToast();

  const [zone, setZone] = useState<HostedZone | null>(null);
  const [loadedZoneId, setLoadedZoneId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(true);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const activeZoneIdRef = useRef(zoneId);
  activeZoneIdRef.current = zoneId;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    setIsEditOpen(false);
    setIsDeleteOpen(false);
    setIsDeleting(false);
  }, [zoneId]);

  const loadZone = useCallback(async () => {
    requestSeqRef.current += 1;
    const seq = requestSeqRef.current;

    setIsLoading(true);
    setIsNotFound(false);
    setErrorMessage(null);

    try {
      const data = await getHostedZone(zoneId);
      if (!isMountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setZone(data);
      setLoadedZoneId(zoneId);
    } catch (error: unknown) {
      if (!isMountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      setZone(null);
      setLoadedZoneId(zoneId);
      if (error instanceof ApiError) {
        if (error.status === 401) {
          void refreshSession();
          return;
        }
        if (error.status === 404) {
          setIsNotFound(true);
          return;
        }
        setErrorMessage(error.message);
      } else {
        setErrorMessage(
          "Unable to load hosted zone details. Check that the backend API is running and try again."
        );
      }
    } finally {
      if (isMountedRef.current && seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [zoneId, refreshSession]);

  useEffect(() => {
    void loadZone();
  }, [loadZone]);

  const isCurrentRouteLoaded = loadedZoneId === zoneId;
  const activeZone =
    isCurrentRouteLoaded && zone && zone.id === zoneId ? zone : null;

  const handleRecordCountChange = useCallback(
    (targetZoneId: string, delta: number) => {
      if (!isMountedRef.current || activeZoneIdRef.current !== targetZoneId) {
        return;
      }
      setZone((prev) =>
        prev && prev.id === targetZoneId
          ? { ...prev, record_count: Math.max(0, prev.record_count + delta) }
          : prev
      );
    },
    []
  );

  const handleEditSuccess = useCallback(
    (updated: HostedZone) => {
      if (!isMountedRef.current || updated.id !== activeZoneIdRef.current) {
        return;
      }
      setIsEditOpen(false);
      setZone(updated);
      setLoadedZoneId(updated.id);
      toast.success("Hosted zone updated", `Saved changes to ${updated.name}.`);
    },
    [toast]
  );

  const handleCopyZoneId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast.info("Copied hosted zone ID", id);
    } catch {
      toast.info("Hosted zone ID", id);
    }
  };

  const handleCopyNameserver = async (nameserver: string) => {
    try {
      await navigator.clipboard.writeText(nameserver);
      toast.info("Copied name server", nameserver);
    } catch {
      toast.info("Name server", nameserver);
    }
  };

  const handleExportZone = async (format: ExportFormat) => {
    if (!activeZone || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const filename = await exportHostedZone(
        activeZone.id,
        activeZone.name,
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
        toast.error("Export failed", "Unable to export this hosted zone.");
      }
    } finally {
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeZone) {
      return;
    }

    const targetZone = activeZone;
    setIsDeleting(true);
    try {
      await deleteHostedZone(targetZone.id);
      if (
        !isMountedRef.current ||
        activeZoneIdRef.current !== targetZone.id
      ) {
        return;
      }
      toast.success(
        "Hosted zone deleted",
        `Removed ${targetZone.name} and its DNS records.`
      );
      router.push("/hosted-zones");
    } catch (error: unknown) {
      if (
        !isMountedRef.current ||
        activeZoneIdRef.current !== targetZone.id
      ) {
        return;
      }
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
      if (isMountedRef.current && activeZoneIdRef.current === targetZone.id) {
        setIsDeleting(false);
      }
    }
  };

  if (isLoading || !isCurrentRouteLoaded) {
    return (
      <div className="awsui-container py-6">
        <LoadingState message="Loading hosted zone details..." />
      </div>
    );
  }

  if (isNotFound) {
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumbs={[
            { label: "Route 53", href: "/" },
            { label: "Hosted Zones", href: "/hosted-zones" },
            { label: zoneId },
          ]}
          title="Hosted zone not found"
        />
        <ErrorState
          title="Hosted zone not found"
          message={`No hosted zone with ID "${zoneId}" exists in your account.`}
        />
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>
    );
  }

  if (errorMessage || !activeZone) {
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumbs={[
            { label: "Route 53", href: "/" },
            { label: "Hosted Zones", href: "/hosted-zones" },
            { label: zoneId },
          ]}
          title="Hosted zone details"
        />
        <ErrorState
          title="Could not load hosted zone"
          message={errorMessage ?? "An unexpected error occurred."}
          onRetry={() => void loadZone()}
        />
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Hosted Zones", href: "/hosted-zones" },
          { label: activeZone.name },
        ]}
        title={activeZone.name}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="px-2.5"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              aria-label="Refresh hosted zone"
              title="Refresh hosted zone"
              onClick={() => void loadZone()}
            />
            <Dropdown
              triggerAriaLabel="Export hosted zone"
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
                    void handleExportZone("json");
                  },
                },
                {
                  id: "export-bind",
                  label: "Export as BIND (.zone)",
                  icon: <FileCode2 className="h-3.5 w-3.5" />,
                  onSelect: () => {
                    void handleExportZone("bind");
                  },
                },
              ]}
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setIsEditOpen(true)}
            >
              Edit zone
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setIsDeleteOpen(true)}
            >
              Delete zone
            </Button>
          </>
        }
      />

      {/* Expandable AWS "Hosted zone details" Container */}
      <section
        aria-label="Hosted zone details"
        className="awsui-container overflow-hidden"
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2 bg-white px-5 py-3.5 ${
            isDetailsExpanded ? "border-b border-[#eaeded]" : ""
          }`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDetailsExpanded((prev) => !prev)}
              aria-expanded={isDetailsExpanded}
              className="inline-flex items-center gap-2 text-left text-[16px] leading-5 font-bold text-[#16191f] hover:text-[#0972d3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              {isDetailsExpanded ? (
                <ChevronDown
                  className="h-4 w-4 text-[#545b64]"
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight
                  className="h-4 w-4 text-[#545b64]"
                  aria-hidden="true"
                />
              )}
              <span>Hosted zone details</span>
            </button>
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
          <span className="text-[12px] font-semibold text-[#545b64]">
            {formatZoneTypeLabel(activeZone.zone_type)} hosted zone
          </span>
        </div>

        {isDetailsExpanded ? (
          <div>
            <dl className="grid grid-cols-1 divide-y divide-[#eaeded] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              <div className="space-y-3 px-5 py-4">
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Hosted zone name
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-bold text-[#16191f]">
                    {activeZone.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Record count
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-bold tabular-nums text-[#16191f]">
                    {activeZone.record_count}
                  </dd>
                </div>
              </div>

              <div className="space-y-3 px-5 py-4">
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Hosted zone ID
                  </dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[13px] text-[#16191f]">
                    <button
                      type="button"
                      onClick={() => void handleCopyZoneId(activeZone.id)}
                      aria-label={`Copy hosted zone ID ${activeZone.id}`}
                      title="Copy hosted zone ID"
                      className="rounded-[2px] p-0.5 text-[#545b64] hover:bg-[#eaeded] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0972d3]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span>{activeZone.id}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Type
                  </dt>
                  <dd className="mt-0.5 text-[13px] text-[#16191f]">
                    {formatZoneTypeLabel(activeZone.zone_type)}
                  </dd>
                </div>
              </div>

              <div className="space-y-3 px-5 py-4">
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Created
                  </dt>
                  <dd className="mt-0.5 text-[13px] text-[#16191f]">
                    {formatTimestamp(activeZone.created_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] font-semibold text-[#545b64]">
                    Last updated
                  </dt>
                  <dd className="mt-0.5 text-[13px] text-[#16191f]">
                    {formatTimestamp(activeZone.updated_at)}
                  </dd>
                </div>
              </div>
            </dl>
            <div className="border-t border-[#eaeded] px-5 py-3">
              <dt className="text-[12px] font-semibold text-[#545b64]">
                Description
              </dt>
              <dd className="mt-0.5 text-[13px] text-[#16191f]">
                {activeZone.comment || (
                  <span className="text-[#687078]">-</span>
                )}
              </dd>
            </div>
            <div
              aria-label="Hosted zone name servers"
              className="border-t border-[#eaeded] px-5 py-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-[12px] font-semibold text-[#545b64]">
                  Hosted zone name servers
                </h3>
                <span className="text-[11px] text-[#545b64]">
                  Assigned authoritative delegation set (read-only; separate from
                  editable NS records below)
                </span>
              </div>
              {activeZone.nameservers.length > 0 ? (
                <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {activeZone.nameservers.map((ns) => (
                    <li
                      key={ns}
                      className="flex items-center gap-1.5 font-mono text-[13px] text-[#16191f]"
                    >
                      <button
                        type="button"
                        onClick={() => void handleCopyNameserver(ns)}
                        aria-label={`Copy name server ${ns}`}
                        title={`Copy ${ns}`}
                        className="rounded-[2px] p-0.5 text-[#545b64] hover:bg-[#eaeded] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0972d3]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="break-all">{ns}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[13px] text-[#687078]">-</p>
              )}
            </div>
          </div>
        ) : null}
      </section>

      {/* DNS Records Section */}
      <DnsRecordsSection
        key={`records-${activeZone.id}`}
        zone={activeZone}
        onRecordCountChange={handleRecordCountChange}
      />

      <div>
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>

      <HostedZoneFormModal
        key={`edit-modal-${activeZone.id}`}
        isOpen={isEditOpen}
        mode="edit"
        initialZone={activeZone}
        onClose={() => setIsEditOpen(false)}
        onSuccess={handleEditSuccess}
        onUnauthorized={() => void refreshSession()}
      />

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => {
          if (!isDeleting) {
            setIsDeleteOpen(false);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete hosted zone"
        confirmLabel="Delete hosted zone"
        variant="danger"
        isLoading={isDeleting}
        message={
          <div className="space-y-3">
            <p>
              Are you sure you want to permanently delete{" "}
              <span className="font-bold">{activeZone.name}</span> (
              <span className="font-mono text-[12px]">{activeZone.id}</span>)?
            </p>
            <p className="rounded-[8px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] text-[#16191f]">
              <strong>Warning:</strong> All associated DNS records (
              {formatRecordCountLabel(activeZone.record_count)}) in this hosted
              zone will also be permanently deleted. This action cannot be
              undone.
            </p>
          </div>
        }
      />
    </div>
  );
}
