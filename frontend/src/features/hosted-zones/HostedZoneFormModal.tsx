"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import { createHostedZone, updateHostedZone } from "./hosted-zones-api";
import type { HostedZone, HostedZoneType, UpdateHostedZonePayload } from "./types";
import {
  MAX_COMMENT_LENGTH,
  validateHostedZoneComment,
  validateHostedZoneName,
  validateHostedZoneType,
} from "./validation";

export interface HostedZoneFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialZone?: HostedZone | null;
  onClose: () => void;
  onSuccess: (zone: HostedZone) => void;
  onUnauthorized?: () => void;
}

interface FieldErrors {
  name?: string;
  zone_type?: string;
  comment?: string;
}

const ZONE_TYPE_OPTIONS = [
  { value: "public", label: "Public hosted zone" },
  { value: "private", label: "Private hosted zone" },
] as const;

export function HostedZoneFormModal({
  isOpen,
  mode,
  initialZone = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: HostedZoneFormModalProps) {
  const formId = useId();
  const commentId = useId();
  const commentErrorId = useId();
  const commentHintId = useId();

  const [name, setName] = useState("");
  const [zoneType, setZoneType] = useState<HostedZoneType>("public");
  const [comment, setComment] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (mode === "edit" && initialZone) {
      setName(initialZone.name);
      setZoneType(initialZone.zone_type);
      setComment(initialZone.comment);
    } else {
      setName("");
      setZoneType("public");
      setComment("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialZone]);

  const trimmedComment = comment.trim();
  const hasEditChanges =
    mode === "edit" &&
    initialZone !== null &&
    (zoneType !== initialZone.zone_type ||
      trimmedComment !== initialZone.comment);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const errors: FieldErrors = {};

    if (mode === "create") {
      const nameCheck = validateHostedZoneName(name);
      if (nameCheck.error) {
        errors.name = nameCheck.error;
      }
    }

    if (!validateHostedZoneType(zoneType)) {
      errors.zone_type = "Select a valid zone type.";
    }

    const commentError = validateHostedZoneComment(comment);
    if (commentError) {
      errors.comment = commentError;
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    if (mode === "edit") {
      if (!initialZone) {
        return;
      }
      const patch: UpdateHostedZonePayload = {};
      if (zoneType !== initialZone.zone_type) {
        patch.zone_type = zoneType;
      }
      if (trimmedComment !== initialZone.comment) {
        patch.comment = trimmedComment;
      }
      if (Object.keys(patch).length === 0) {
        return;
      }

      setIsSubmitting(true);
      try {
        const updated = await updateHostedZone(initialZone.id, patch);
        onSuccess(updated);
      } catch (error: unknown) {
        if (error instanceof ApiError) {
          if (error.status === 401) {
            onUnauthorized?.();
          }
          setFormError(error.message);
        } else {
          setFormError(
            "Unable to update the hosted zone. Check your connection and try again."
          );
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const nameCheck = validateHostedZoneName(name);
    if (!nameCheck.normalized) {
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createHostedZone({
        name: nameCheck.normalized,
        zone_type: zoneType,
        comment: trimmedComment,
      });
      onSuccess(created);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
        }
        if (error.status === 409) {
          setFieldErrors((prev) => ({
            ...prev,
            name: error.message,
          }));
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError(
          "Unable to create the hosted zone. Check your connection and try again."
        );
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
      title={mode === "create" ? "Create hosted zone" : "Edit hosted zone"}
      description={
        mode === "create"
          ? "Define a domain name and type for your new Route 53 hosted zone."
          : "Update metadata for this hosted zone. Domain names cannot be changed."
      }
      size="md"
      closeOnBackdropClick={!isSubmitting}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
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
            disabled={mode === "edit" && !hasEditChanges}
          >
            {mode === "create" ? "Create hosted zone" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[3px] border border-[#d13212] bg-[#fdf3f1] p-2.5 text-[12px] text-[#16191f]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
              aria-hidden="true"
            />
            <span>{formError}</span>
          </div>
        ) : null}

        {mode === "create" ? (
          <Input
            label="Domain name"
            name="name"
            required
            placeholder="example.com"
            helperText="Valid FQDN without leading dots or IP addresses (e.g., example.com or corp.123)."
            value={name}
            disabled={isSubmitting}
            error={fieldErrors.name}
            onChange={(event) => {
              setName(event.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
          />
        ) : (
          <Input
            label="Domain name"
            name="name"
            value={name}
            disabled
            helperText="Domain names are immutable to protect associated DNS records."
          />
        )}

        <Select
          label="Zone type"
          name="zone_type"
          required
          options={ZONE_TYPE_OPTIONS}
          value={zoneType}
          disabled={isSubmitting}
          error={fieldErrors.zone_type}
          helperText="Public zones route internet traffic; private zones are intended for internal domains."
          onChange={(event) => {
            const next = event.target.value;
            if (validateHostedZoneType(next)) {
              setZoneType(next);
              if (fieldErrors.zone_type) {
                setFieldErrors((prev) => ({ ...prev, zone_type: undefined }));
              }
            }
          }}
        />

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
            rows={3}
            maxLength={MAX_COMMENT_LENGTH}
            value={comment}
            disabled={isSubmitting}
            aria-invalid={fieldErrors.comment ? true : undefined}
            aria-describedby={
              fieldErrors.comment ? commentErrorId : commentHintId
            }
            placeholder="Optional description of this hosted zone"
            onChange={(event) => {
              setComment(event.target.value);
              if (fieldErrors.comment) {
                setFieldErrors((prev) => ({ ...prev, comment: undefined }));
              }
            }}
            className={[
              "block w-full rounded-[3px] border bg-white px-2.5 py-1.5 text-[13px] text-[#16191f]",
              "placeholder:text-[#687078] transition-colors focus:outline-none focus:ring-1 focus:ring-offset-0",
              fieldErrors.comment
                ? "border-[#d13212] focus:border-[#d13212] focus:ring-[#d13212]"
                : "border-[#879596] focus:border-[#0972d3] focus:ring-[#0972d3]",
              "disabled:cursor-not-allowed disabled:border-[#d5dbdb] disabled:bg-[#f2f3f3] disabled:text-[#545b64]",
            ].join(" ")}
          />
          {fieldErrors.comment ? (
            <p
              id={commentErrorId}
              role="alert"
              className="text-[12px] font-medium text-[#d13212]"
            >
              {fieldErrors.comment}
            </p>
          ) : (
            <p id={commentHintId} className="text-[12px] text-[#545b64]">
              {comment.length}/{MAX_COMMENT_LENGTH} characters
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
