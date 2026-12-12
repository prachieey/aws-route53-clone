"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import { createResolverRule, updateResolverRule } from "./resolver-api";
import type {
  ResolverEndpoint,
  ResolverRule,
  ResolverRuleType,
} from "./types";

export interface ResolverRuleFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialRule?: ResolverRule | null;
  endpoints: readonly ResolverEndpoint[];
  onClose: () => void;
  onSuccess: (rule: ResolverRule) => void;
  onUnauthorized?: () => void;
}

const RULE_TYPE_OPTIONS = [
  { value: "FORWARD", label: "Forward" },
  { value: "SYSTEM", label: "System" },
  { value: "RECURSIVE", label: "Recursive" },
] as const;

export function ResolverRuleFormModal({
  isOpen,
  mode,
  initialRule = null,
  endpoints,
  onClose,
  onSuccess,
  onUnauthorized,
}: ResolverRuleFormModalProps) {
  const formId = useId();
  const targetsId = useId();
  const vpcsId = useId();
  const commentId = useId();

  const [name, setName] = useState("");
  const [domainName, setDomainName] = useState("");
  const [ruleType, setRuleType] = useState<ResolverRuleType>("FORWARD");
  const [endpointId, setEndpointId] = useState("");
  const [targetIpsText, setTargetIpsText] = useState("10.20.0.53");
  const [associatedVpcsText, setAssociatedVpcsText] = useState("vpc-0a1b2c3d");
  const [comment, setComment] = useState("");

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    domainName?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (mode === "edit" && initialRule) {
      setName(initialRule.name);
      setDomainName(initialRule.domain_name);
      setRuleType(initialRule.rule_type);
      setEndpointId(initialRule.resolver_endpoint_id ?? "");
      setTargetIpsText(initialRule.target_ips.join("\n"));
      setAssociatedVpcsText(initialRule.associated_vpcs.join("\n"));
      setComment(initialRule.comment);
    } else {
      setName("");
      setDomainName("");
      setRuleType("FORWARD");
      setEndpointId("");
      setTargetIpsText("10.20.0.53");
      setAssociatedVpcsText("vpc-0a1b2c3d");
      setComment("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialRule]);

  const endpointOptions = [
    { value: "", label: "None (unassigned)" },
    ...endpoints.map((ep) => ({
      value: ep.id,
      label: `${ep.name} (${ep.direction} · ${ep.vpc_id})`,
    })),
  ];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const errors: { name?: string; domainName?: string } = {};
    if (!name.trim()) {
      errors.name = "Rule name is required.";
    }
    if (!domainName.trim()) {
      errors.domainName = "Domain name is required.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const targetIps = targetIpsText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const associatedVpcs = associatedVpcsText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        domain_name: domainName.trim(),
        rule_type: ruleType,
        resolver_endpoint_id: endpointId || null,
        target_ips: targetIps,
        associated_vpcs: associatedVpcs,
        status: "COMPLETE" as const,
        comment: comment.trim(),
      };
      const saved =
        mode === "edit" && initialRule
          ? await updateResolverRule(initialRule.id, payload)
          : await createResolverRule(payload);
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
        setFormError("Unable to save resolver rule. Please try again.");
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
      title={mode === "create" ? "Create resolver rule" : "Edit resolver rule"}
      description="Configure a simulated DNS forwarding rule and its VPC associations."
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
            {mode === "create" ? "Create rule" : "Save changes"}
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
            label="Rule name"
            name="name"
            required
            placeholder="corp-internal-forward"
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
          <Input
            label="Domain name"
            name="domain_name"
            required
            placeholder="corp.internal"
            value={domainName}
            disabled={isSubmitting}
            error={fieldErrors.domainName}
            onChange={(e) => {
              setDomainName(e.target.value);
              if (fieldErrors.domainName) {
                setFieldErrors((prev) => ({ ...prev, domainName: undefined }));
              }
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Rule type"
            name="rule_type"
            options={RULE_TYPE_OPTIONS}
            value={ruleType}
            disabled={isSubmitting}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "FORWARD" || v === "SYSTEM" || v === "RECURSIVE") {
                setRuleType(v);
              }
            }}
          />
          <Select
            label="Outbound resolver endpoint"
            name="resolver_endpoint_id"
            options={endpointOptions}
            value={endpointId}
            disabled={isSubmitting}
            onChange={(e) => setEndpointId(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={targetsId}
              className="text-[13px] leading-5 font-bold text-[#16191f]"
            >
              Target IP addresses
            </label>
            <textarea
              id={targetsId}
              name="target_ips"
              rows={2}
              value={targetIpsText}
              disabled={isSubmitting}
              onChange={(e) => setTargetIpsText(e.target.value)}
              className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 font-mono text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor={vpcsId}
              className="text-[13px] leading-5 font-bold text-[#16191f]"
            >
              Associated VPC IDs
            </label>
            <textarea
              id={vpcsId}
              name="associated_vpcs"
              rows={2}
              value={associatedVpcsText}
              disabled={isSubmitting}
              onChange={(e) => setAssociatedVpcsText(e.target.value)}
              className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 font-mono text-[13px] text-[#16191f] focus:border-[#0972d3] focus:outline-none"
            />
          </div>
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
