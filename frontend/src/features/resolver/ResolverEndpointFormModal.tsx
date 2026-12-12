"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import {
  createResolverEndpoint,
  updateResolverEndpoint,
} from "./resolver-api";
import type {
  ResolverDirection,
  ResolverEndpoint,
  ResolverEndpointStatus,
} from "./types";

export interface ResolverEndpointFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialEndpoint?: ResolverEndpoint | null;
  onClose: () => void;
  onSuccess: (ep: ResolverEndpoint) => void;
  onUnauthorized?: () => void;
}

const DIRECTION_OPTIONS = [
  { value: "INBOUND", label: "Inbound" },
  { value: "OUTBOUND", label: "Outbound" },
] as const;

const STATUS_OPTIONS = [
  { value: "OPERATIONAL", label: "Operational" },
  { value: "CREATING", label: "Creating" },
  { value: "ACTION_NEEDED", label: "Action needed" },
] as const;

export function ResolverEndpointFormModal({
  isOpen,
  mode,
  initialEndpoint = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: ResolverEndpointFormModalProps) {
  const formId = useId();
  const ipsId = useId();
  const commentId = useId();

  const [name, setName] = useState("");
  const [direction, setDirection] = useState<ResolverDirection>("INBOUND");
  const [vpcId, setVpcId] = useState("vpc-0a1b2c3d");
  const [ipsText, setIpsText] = useState("10.0.1.10\n10.0.2.10");
  const [status, setStatus] = useState<ResolverEndpointStatus>("OPERATIONAL");
  const [comment, setComment] = useState("");

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    vpcId?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (mode === "edit" && initialEndpoint) {
      setName(initialEndpoint.name);
      setDirection(initialEndpoint.direction);
      setVpcId(initialEndpoint.vpc_id);
      setIpsText(initialEndpoint.ip_addresses.join("\n"));
      setStatus(initialEndpoint.status);
      setComment(initialEndpoint.comment);
    } else {
      setName("");
      setDirection("INBOUND");
      setVpcId("vpc-0a1b2c3d");
      setIpsText("10.0.1.10\n10.0.2.10");
      setStatus("OPERATIONAL");
      setComment("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialEndpoint]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const errors: { name?: string; vpcId?: string } = {};
    if (!name.trim()) {
      errors.name = "Endpoint name is required.";
    }
    if (!vpcId.trim()) {
      errors.vpcId = "VPC ID is required.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const ipAddresses = ipsText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        direction,
        vpc_id: vpcId.trim(),
        ip_addresses: ipAddresses,
        status,
        comment: comment.trim(),
      };
      const saved =
        mode === "edit" && initialEndpoint
          ? await updateResolverEndpoint(initialEndpoint.id, payload)
          : await createResolverEndpoint(payload);
      onSuccess(saved);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
        }
        if (error.status === 409) {
          setFieldErrors((prev) => ({ ...prev, name: error.message }));
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError("Unable to save resolver endpoint. Please try again.");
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
      title={
        mode === "create"
          ? "Create resolver endpoint"
          : "Edit resolver endpoint"
      }
      description="Configure a simulated inbound or outbound VPC resolver endpoint."
      size="md"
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
            {mode === "create" ? "Create endpoint" : "Save changes"}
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

        <Input
          label="Endpoint name"
          name="name"
          required
          placeholder="corp-inbound-ep"
          value={name}
          disabled={isSubmitting}
          error={fieldErrors.name}
          onChange={(e) => {
            setName(e.target.value);
            if (fieldErrors.name) {
              setFieldErrors((prev) => ({ ...prev, name: undefined }));
            }
          }}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Direction"
            name="direction"
            options={DIRECTION_OPTIONS}
            value={direction}
            disabled={isSubmitting}
            onChange={(e) =>
              setDirection(
                e.target.value === "OUTBOUND" ? "OUTBOUND" : "INBOUND"
              )
            }
          />
          <Select
            label="Simulated status"
            name="status"
            options={STATUS_OPTIONS}
            value={status}
            disabled={isSubmitting}
            onChange={(e) => {
              const v = e.target.value;
              if (
                v === "OPERATIONAL" ||
                v === "CREATING" ||
                v === "ACTION_NEEDED"
              ) {
                setStatus(v);
              }
            }}
          />
        </div>

        <Input
          label="VPC ID"
          name="vpc_id"
          required
          placeholder="vpc-0a1b2c3d"
          value={vpcId}
          disabled={isSubmitting}
          error={fieldErrors.vpcId}
          onChange={(e) => {
            setVpcId(e.target.value);
            if (fieldErrors.vpcId) {
              setFieldErrors((prev) => ({ ...prev, vpcId: undefined }));
            }
          }}
        />

        <div className="flex flex-col gap-1">
          <label
            htmlFor={ipsId}
            className="text-[13px] leading-5 font-bold text-[#16191f]"
          >
            IP addresses (one per line or comma-separated)
          </label>
          <textarea
            id={ipsId}
            name="ip_addresses"
            rows={2}
            value={ipsText}
            disabled={isSubmitting}
            onChange={(e) => setIpsText(e.target.value)}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 font-mono text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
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
            onChange={(e) => setComment(e.target.value)}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
          />
        </div>
      </form>
    </Modal>
  );
}
