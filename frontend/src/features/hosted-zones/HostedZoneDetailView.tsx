"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Database, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { PageHeader } from "@/components/layout";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/features/auth";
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

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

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
      <div className="rounded border border-[#d5dbdb] bg-white">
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
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0972d3] hover:underline"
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
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0972d3] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: "Route 53", href: "/" },
          { label: "Hosted Zones", href: "/hosted-zones" },
          { label: activeZone.name },
        ]}
        title={activeZone.name}
        description="Hosted zone metadata and DNS record summary."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              aria-label="Refresh hosted zone"
              onClick={() => void loadZone()}
            >
              Refresh
            </Button>
            <Button
              type="button"
              variant="secondary"
              leftIcon={<Pencil className="h-4 w-4" />}
              onClick={() => setIsEditOpen(true)}
            >
              Edit zone
            </Button>
            <Button
              type="button"
              variant="danger"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => setIsDeleteOpen(true)}
            >
              Delete zone
            </Button>
          </>
        }
      />

      {/* Zone Summary Card */}
      <section
        aria-label="Hosted zone details"
        className="rounded border border-[#d5dbdb] bg-white"
      >
        <div className="flex items-center justify-between border-b border-[#eaeded] px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#16191f]">
            Hosted zone details
          </h2>
          <Badge variant={activeZone.zone_type === "public" ? "info" : "neutral"}>
            {formatZoneTypeLabel(activeZone.zone_type)}
          </Badge>
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 px-5 py-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-[#545b64]">
              Hosted zone name
            </dt>
            <dd className="mt-1 text-sm font-semibold text-[#16191f]">
              {activeZone.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#545b64]">
              Hosted zone ID
            </dt>
            <dd className="mt-1 font-mono text-sm text-[#16191f]">
              {activeZone.id}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#545b64]">Type</dt>
            <dd className="mt-1 text-sm text-[#16191f]">
              {formatZoneTypeLabel(activeZone.zone_type)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#545b64]">Record count</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-[#16191f]">
              {activeZone.record_count}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#545b64]">Created</dt>
            <dd className="mt-1 text-sm text-[#16191f]">
              {formatTimestamp(activeZone.created_at)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#545b64]">Last updated</dt>
            <dd className="mt-1 text-sm text-[#16191f]">
              {formatTimestamp(activeZone.updated_at)}
            </dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs font-medium text-[#545b64]">Description</dt>
            <dd className="mt-1 text-sm text-[#16191f]">
              {activeZone.comment || (
                <span className="text-[#879596]">No description provided.</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* DNS Records Section Placeholder (next milestone) */}
      <section aria-label="Records">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#16191f]">
            Records ({activeZone.record_count})
          </h2>
          <Badge variant="neutral">Milestone 7</Badge>
        </div>
        <EmptyState
          icon={<Database className="h-5 w-5" />}
          title="DNS record management UI coming in the next milestone"
          description={`This hosted zone currently has ${formatRecordCountLabel(activeZone.record_count)}. Editing zone metadata preserves all existing DNS records.`}
        />
      </section>

      <div>
        <Link
          href="/hosted-zones"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0972d3] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Hosted Zones</span>
        </Link>
      </div>

      <HostedZoneFormModal
        key={activeZone.id}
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
          <div className="space-y-2">
            <p>
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold">{activeZone.name}</span> (
              <span className="font-mono text-xs">{activeZone.id}</span>)?
            </p>
            <p className="rounded border border-[#d13212]/40 bg-[#fdf3f1] p-2.5 text-xs text-[#99220a]">
              Warning: All associated DNS records (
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
