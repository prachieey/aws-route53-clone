"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import { createProfile, updateProfile } from "./profiles-api";
import type { DnsProfile, ProfileStatus } from "./types";

export interface ProfileFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialProfile?: DnsProfile | null;
  onClose: () => void;
  onSuccess: (profile: DnsProfile) => void;
  onUnauthorized?: () => void;
}

const STATUS_OPTIONS = [
  { value: "COMPLETE", label: "Complete" },
  { value: "FAILED", label: "Failed" },
] as const;

export function ProfileFormModal({
  isOpen,
  mode,
  initialProfile = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: ProfileFormModalProps) {
  const formId = useId();
  const commentId = useId();

  const [name, setName] = useState("");
  const [status, setStatus] = useState<ProfileStatus>("COMPLETE");
  const [comment, setComment] = useState("");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (mode === "edit" && initialProfile) {
      setName(initialProfile.name);
      setStatus(initialProfile.status);
      setComment(initialProfile.comment);
    } else {
      setName("");
      setStatus("COMPLETE");
      setComment("");
    }
    setNameError(undefined);
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialProfile]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setNameError(undefined);

    if (!name.trim()) {
      setNameError("Profile name is required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const saved =
        mode === "edit" && initialProfile
          ? await updateProfile(initialProfile.id, {
              name: name.trim(),
              status,
              comment: comment.trim(),
            })
          : await createProfile({
              name: name.trim(),
              status,
              comment: comment.trim(),
            });
      onSuccess(saved);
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
        setFormError("Unable to save profile. Please try again.");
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
      title={mode === "create" ? "Create profile" : "Edit profile"}
      description={
        mode === "create"
          ? "Create a simulated Route 53 Profile to group VPCs, hosted zones, and resolver rules."
          : "Update the name, status, or description for this simulated Route 53 Profile."
      }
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
            {mode === "create" ? "Create profile" : "Save changes"}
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
          label="Profile name"
          name="name"
          required
          placeholder="prod-shared-dns-profile"
          value={name}
          disabled={isSubmitting}
          error={nameError}
          onChange={(e) => {
            setName(e.target.value);
            if (nameError) {
              setNameError(undefined);
            }
          }}
        />

        <Select
          label="Status"
          name="status"
          options={STATUS_OPTIONS}
          value={status}
          disabled={isSubmitting}
          onChange={(e) =>
            setStatus(e.target.value === "FAILED" ? "FAILED" : "COMPLETE")
          }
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
