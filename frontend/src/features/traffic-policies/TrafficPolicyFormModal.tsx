"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import {
  createTrafficPolicy,
  updateTrafficPolicy,
} from "./traffic-policies-api";
import type {
  TrafficPolicy,
  TrafficPolicyEndpoint,
  TrafficPolicyRoutingType,
} from "./types";

export interface TrafficPolicyFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialPolicy?: TrafficPolicy | null;
  onClose: () => void;
  onSuccess: (policy: TrafficPolicy) => void;
  onUnauthorized?: () => void;
}

const ROUTING_TYPE_OPTIONS = [
  { value: "weighted", label: "Weighted" },
  { value: "latency", label: "Latency" },
  { value: "failover", label: "Failover" },
  { value: "geolocation", label: "Geolocation" },
  { value: "geoproximity", label: "Geoproximity" },
] as const;

const ROUTING_TYPES = new Set<string>(
  ROUTING_TYPE_OPTIONS.map((item) => item.value)
);

function isRoutingType(value: string): value is TrafficPolicyRoutingType {
  return ROUTING_TYPES.has(value);
}

export function TrafficPolicyFormModal({
  isOpen,
  mode,
  initialPolicy = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: TrafficPolicyFormModalProps) {
  const formId = useId();
  const commentId = useId();
  const recordsId = useId();

  const [name, setName] = useState("");
  const [routingType, setRoutingType] =
    useState<TrafficPolicyRoutingType>("weighted");
  const [comment, setComment] = useState("");
  const [endpoints, setEndpoints] = useState<TrafficPolicyEndpoint[]>([
    { target: "", weight: 100, region: "us-east-1", failover_role: "primary" },
  ]);
  const [associatedRecordsText, setAssociatedRecordsText] = useState("");
  const [bumpVersion, setBumpVersion] = useState(true);

  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (mode === "edit" && initialPolicy) {
      setName(initialPolicy.name);
      setRoutingType(initialPolicy.routing_type);
      setComment(initialPolicy.comment);
      setEndpoints(
        initialPolicy.endpoints.length > 0
          ? initialPolicy.endpoints.map((ep) => ({ ...ep }))
          : [{ target: "", weight: 100, region: "us-east-1", failover_role: "primary" }]
      );
      setAssociatedRecordsText(initialPolicy.associated_records.join("\n"));
      setBumpVersion(true);
    } else {
      setName("");
      setRoutingType("weighted");
      setComment("");
      setEndpoints([
        { target: "", weight: 100, region: "us-east-1", failover_role: "primary" },
      ]);
      setAssociatedRecordsText("");
      setBumpVersion(true);
    }
    setNameError(undefined);
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialPolicy]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setNameError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Policy name is required.");
      return;
    }

    const cleanedEndpoints: TrafficPolicyEndpoint[] = endpoints
      .filter((ep) => ep.target.trim().length > 0)
      .map((ep) => ({
        target: ep.target.trim(),
        weight:
          routingType === "weighted" && ep.weight !== undefined && ep.weight !== null
            ? Number(ep.weight)
            : null,
        region:
          routingType === "latency" ||
          routingType === "geolocation" ||
          routingType === "geoproximity"
            ? ep.region?.trim() || "us-east-1"
            : null,
        failover_role:
          routingType === "failover"
            ? ep.failover_role ?? "primary"
            : null,
      }));

    const associatedRecords = associatedRecordsText
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      if (mode === "edit" && initialPolicy) {
        const updated = await updateTrafficPolicy(initialPolicy.id, {
          name: trimmedName,
          routing_type: routingType,
          comment: comment.trim(),
          endpoints: cleanedEndpoints,
          associated_records: associatedRecords,
          bump_version: bumpVersion,
        });
        onSuccess(updated);
      } else {
        const created = await createTrafficPolicy({
          name: trimmedName,
          routing_type: routingType,
          comment: comment.trim(),
          endpoints: cleanedEndpoints,
          associated_records: associatedRecords,
        });
        onSuccess(created);
      }
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
        }
        if (error.status === 409) {
          setNameError(error.message);
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError("Unable to save traffic policy. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
      title={mode === "create" ? "Create traffic policy" : "Edit traffic policy"}
      description={
        mode === "create"
          ? "Configure a simulated Route 53 traffic routing policy."
          : `Update policy configuration (current version: v${initialPolicy?.version ?? 1}).`
      }
      size="lg"
      closeOnBackdropClick={!isSubmitting}
      footer={
        <>
          <Button
            type="button"
            variant="link"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSubmitting}
          >
            {mode === "create" ? "Create traffic policy" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[8px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] text-[#16191f]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
              aria-hidden="true"
            />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Policy name"
            name="name"
            required
            placeholder="api-weighted-policy"
            value={name}
            disabled={isSubmitting}
            error={nameError}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) {
                setNameError(undefined);
              }
            }}
          />

          <Select
            label="Routing type"
            name="routing_type"
            required
            options={ROUTING_TYPE_OPTIONS}
            value={routingType}
            disabled={isSubmitting}
            onChange={(event) => {
              if (isRoutingType(event.target.value)) {
                setRoutingType(event.target.value);
              }
            }}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-[#16191f]">
              Routing endpoints
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              disabled={isSubmitting}
              onClick={() =>
                setEndpoints((prev) => [
                  ...prev,
                  {
                    target: "",
                    weight: 50,
                    region: "us-west-2",
                    failover_role: "secondary",
                  },
                ])
              }
            >
              Add endpoint
            </Button>
          </div>

          <div className="space-y-2 rounded-[8px] border border-[#d5dbdb] bg-[#fafafa] p-3">
            {endpoints.map((ep, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
              >
                <input
                  type="text"
                  aria-label={`Endpoint ${idx + 1} target`}
                  placeholder="e.g. 203.0.113.10 or app-east.example.com"
                  value={ep.target}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    const next = [...endpoints];
                    next[idx] = { ...ep, target: e.target.value };
                    setEndpoints(next);
                  }}
                  className="h-[32px] min-w-0 flex-1 rounded-[8px] border border-[#879596] bg-white px-2.5 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                />

                {routingType === "weighted" ? (
                  <input
                    type="number"
                    min={0}
                    max={255}
                    aria-label={`Endpoint ${idx + 1} weight`}
                    placeholder="Weight"
                    value={ep.weight ?? 100}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const next = [...endpoints];
                      next[idx] = { ...ep, weight: Number(e.target.value) };
                      setEndpoints(next);
                    }}
                    className="h-[32px] w-24 rounded-[8px] border border-[#879596] bg-white px-2.5 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                  />
                ) : null}

                {routingType === "latency" ||
                routingType === "geolocation" ||
                routingType === "geoproximity" ? (
                  <input
                    type="text"
                    aria-label={`Endpoint ${idx + 1} region`}
                    placeholder="us-east-1"
                    value={ep.region ?? ""}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const next = [...endpoints];
                      next[idx] = { ...ep, region: e.target.value };
                      setEndpoints(next);
                    }}
                    className="h-[32px] w-32 rounded-[8px] border border-[#879596] bg-white px-2.5 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                  />
                ) : null}

                {routingType === "failover" ? (
                  <select
                    aria-label={`Endpoint ${idx + 1} failover role`}
                    value={ep.failover_role ?? "primary"}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const next = [...endpoints];
                      next[idx] = {
                        ...ep,
                        failover_role:
                          e.target.value === "secondary" ? "secondary" : "primary",
                      };
                      setEndpoints(next);
                    }}
                    className="h-[32px] w-28 rounded-[8px] border border-[#879596] bg-white px-2 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
                  >
                    <option value="primary">Primary</option>
                    <option value="secondary">Secondary</option>
                  </select>
                ) : null}

                {endpoints.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Remove endpoint ${idx + 1}`}
                    onClick={() =>
                      setEndpoints((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded p-1.5 text-[#545b64] hover:bg-[#eaeded] hover:text-[#d13212]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor={recordsId}
            className="text-[13px] leading-5 font-bold text-[#16191f]"
          >
            Associated DNS records
          </label>
          <textarea
            id={recordsId}
            name="associated_records"
            rows={2}
            value={associatedRecordsText}
            disabled={isSubmitting}
            placeholder="e.g. api.example.com (A), www.example.com (CNAME)"
            onChange={(e) => setAssociatedRecordsText(e.target.value)}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 text-[13px] text-[#16191f] placeholder:italic placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor={commentId}
            className="text-[13px] leading-5 font-bold text-[#16191f]"
          >
            Description / Comment
          </label>
          <textarea
            id={commentId}
            name="comment"
            rows={2}
            maxLength={500}
            value={comment}
            disabled={isSubmitting}
            placeholder="Optional description of this traffic policy"
            onChange={(e) => setComment(e.target.value)}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 text-[13px] text-[#16191f] placeholder:italic placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
          />
        </div>

        {mode === "edit" ? (
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#16191f]">
            <input
              type="checkbox"
              checked={bumpVersion}
              onChange={(e) => setBumpVersion(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0972d3]"
            />
            <span>
              Publish as new version (v{(initialPolicy?.version ?? 1) + 1})
            </span>
          </label>
        ) : null}
      </form>
    </Modal>
  );
}
