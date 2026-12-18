"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  FileJson,
  Info,
  RefreshCw,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import {
  OPEN_HELP_PANEL_EVENT,
  SET_BREADCRUMB_LABEL_EVENT,
} from "@/components/layout/ConsoleShell";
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
import { SHORTCUT_EVENTS } from "@/features/shortcuts";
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

  useEffect(() => {
    if (activeZone) {
      window.dispatchEvent(
        new CustomEvent(SET_BREADCRUMB_LABEL_EVENT, {
          detail: activeZone.name,
        })
      );
    }
    return () => {
      window.dispatchEvent(
        new CustomEvent(SET_BREADCRUMB_LABEL_EVENT, { detail: null })
      );
    };
  }, [activeZone]);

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
      <div className="rounded-[6px] border border-[#d5dbdb] bg-white py-8">
        <LoadingState message="Loading hosted zone details..." />
      </div>
    );
  }

  if (isNotFound) {
    return (
      <div className="space-y-4">
        <h1 className="text-[20px] font-bold text-[#16191f]">
          Hosted zone not found
        </h1>
        <ErrorState
          title="Hosted zone not found"
          message={`No hosted zone with ID "${zoneId}" exists in your account.`}
        />
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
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
        <h1 className="text-[20px] font-bold text-[#16191f]">
          Hosted zone details
        </h1>
        <ErrorState
          title="Could not load hosted zone"
          message={errorMessage ?? "An unexpected error occurred."}
          onRetry={() => void loadZone()}
        />
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Zone Title + Primary Action Row matching reference screenshot */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-baseline gap-2">
            <h1 className="!text-[20px] !leading-7 font-bold text-[#16191f]">
              {activeZone.name}
            </h1>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent(OPEN_HELP_PANEL_EVENT))
              }
              className="text-[12px] font-semibold text-[#0972d3] hover:text-[#033160] hover:underline"
            >
              Info
            </button>
          </div>
          <p className="mt-0.5 font-mono text-[12px] text-[#545b64]">
            Hosted zone ID: {activeZone.id}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="px-2"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            aria-label="Refresh hosted zone"
            title="Refresh hosted zone"
            onClick={() => void loadZone()}
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(SHORTCUT_EVENTS.IMPORT_BIND))
            }
          >
            Import zone file
          </Button>
          <Dropdown
            triggerAriaLabel="Export hosted zone"
            triggerClassName="h-[30px] rounded-[4px] border border-[#879596] bg-white px-3 text-[12px] font-semibold text-[#16191f] hover:bg-[#fafafa] hover:border-[#545b64] disabled:border-[#d5dbdb] disabled:text-[#9ba7b6]"
            triggerLabel={
              <span>{isExporting ? "Exporting..." : "Export"}</span>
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
            Edit hosted zone
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setIsDeleteOpen(true)}
          >
            Delete hosted zone
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(SHORTCUT_EVENTS.CREATE))
            }
          >
            Create record
          </Button>
        </div>
      </div>

      {/* Collapsible Hosted Zone Details Container matching reference screenshot */}
      <section
        aria-label="Hosted zone details"
        className="rounded-[6px] border border-[#d5dbdb] bg-white"
      >
        <button
          type="button"
          onClick={() => setIsDetailsExpanded((prev) => !prev)}
          aria-expanded={isDetailsExpanded}
          className="flex w-full items-center gap-1.5 px-4 py-3 text-left text-[14px] font-bold text-[#16191f] hover:bg-[#fafafa]"
        >
          {isDetailsExpanded ? (
            <ChevronDown className="h-4 w-4 text-[#414d5c]" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-[#414d5c]" aria-hidden="true" />
          )}
          <span>Hosted zone details</span>
        </button>

        {isDetailsExpanded ? (
          <div className="grid grid-cols-1 gap-x-10 gap-y-4 border-t border-[#eaeded] px-5 py-4 md:grid-cols-2">
            {/* Left Column */}
            <div className="space-y-3.5">
              <div>
                <p className="text-[12px] font-bold text-[#16191f]">
                  Hosted zone name
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#414d5c]">
                  {activeZone.name}
                </p>
              </div>

              <div>
                <p className="text-[12px] font-bold text-[#16191f]">Type</p>
                <p className="mt-0.5 text-[12.5px]">
                  {activeZone.zone_type === "public" ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#037f0c]">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {formatZoneTypeLabel(activeZone.zone_type)} hosted zone
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-[#0972d3]">
                      <Info
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {formatZoneTypeLabel(activeZone.zone_type)} hosted zone
                      </span>
                    </span>
                  )}
                </p>
              </div>

              <div>
                <p className="text-[12px] font-bold text-[#16191f]">
                  Description
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#414d5c]">
                  {activeZone.comment || "-"}
                </p>
              </div>

              <div>
                <p className="text-[12px] font-bold text-[#16191f]">
                  Last updated
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#414d5c]">
                  {formatTimestamp(activeZone.updated_at)}
                </p>
              </div>

              {activeZone.zone_type === "private" ? (
                <div>
                  <p className="text-[12px] font-bold text-[#16191f]">
                    Associated VPC (mock)
                  </p>
                  <p className="mt-0.5 font-mono text-[12px] text-[#414d5c]">
                    vpc-0a1b2c3d4e5f67890 (us-east-1)
                  </p>
                </div>
              ) : null}
            </div>

            {/* Right Column */}
            <div className="space-y-3.5 border-t border-[#eaeded] pt-3.5 md:border-t-0 md:border-l md:pt-0 md:pl-8">
              <div>
                <p className="text-[12px] font-bold text-[#16191f]">
                  Hosted zone ID
                </p>
                <div className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[#414d5c]">
                  <button
                    type="button"
                    onClick={() => void handleCopyZoneId(activeZone.id)}
                    aria-label={`Copy hosted zone ID ${activeZone.id}`}
                    title="Copy hosted zone ID"
                    className="rounded-[2px] p-0.5 text-[#0972d3] hover:bg-[#f2f8fd]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span>{activeZone.id}</span>
                </div>
              </div>

              <div>
                <p className="text-[12px] font-bold text-[#16191f]">
                  Record count
                </p>
                <p className="mt-0.5 tabular-nums text-[12.5px] text-[#414d5c]">
                  {activeZone.record_count}
                </p>
              </div>

              <div>
                <p className="text-[12px] font-bold text-[#16191f]">Created</p>
                <p className="mt-0.5 text-[12.5px] text-[#414d5c]">
                  {formatTimestamp(activeZone.created_at)}
                </p>
              </div>

              <div aria-label="Hosted zone name servers">
                <h3 className="text-[12px] font-bold text-[#16191f]">
                  Hosted zone name servers
                </h3>
                <span className="sr-only">
                  Assigned authoritative delegation set (read-only; separate from
                  editable NS records below)
                </span>
                {activeZone.nameservers.length > 0 ? (
                  <ul className="mt-1 space-y-1">
                    {activeZone.nameservers.map((ns) => (
                      <li
                        key={ns}
                        className="flex items-center gap-1.5 font-mono text-[12px] text-[#414d5c]"
                      >
                        <button
                          type="button"
                          onClick={() => void handleCopyNameserver(ns)}
                          aria-label={`Copy name server ${ns}`}
                          title={`Copy ${ns}`}
                          className="rounded-[2px] p-0.5 text-[#0972d3] hover:bg-[#f2f8fd]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="break-all">{ns}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-[12.5px] text-[#687078]">-</p>
                )}
              </div>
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
            <p className="rounded-[6px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] text-[#16191f]">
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
