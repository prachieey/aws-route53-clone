"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import { createDnsRecord, updateDnsRecord } from "./dns-records-api";
import { RecordValuesEditor } from "./RecordValuesEditor";
import type {
  DnsRecord,
  DnsRecordType,
  RecordValueRow,
  UpdateDnsRecordPayload,
} from "./types";
import { SUPPORTED_DNS_RECORD_TYPES } from "./types";
import {
  createEmptyValueRow,
  DEFAULT_TTL,
  MAX_RECORD_COMMENT_LENGTH,
  parseRecordValuesToRows,
  resolveRecordNameInput,
  serializeAndValidateRecordRows,
  toRelativeRecordName,
  validateTtlInput,
} from "./validation";

export interface DnsRecordFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  zoneId: string;
  zoneName: string;
  initialRecord?: DnsRecord | null;
  onClose: () => void;
  onSuccess: (record: DnsRecord) => void;
  onUnauthorized?: () => void;
}

const RECORD_TYPE_DESCRIPTIONS: Record<DnsRecordType, string> = {
  A: "A – IPv4 address",
  AAAA: "AAAA – IPv6 address",
  CNAME: "CNAME – Canonical name",
  TXT: "TXT – Text / SPF / DKIM",
  MX: "MX – Mail exchange",
  NS: "NS – Name server",
  PTR: "PTR – Pointer record",
  SRV: "SRV – Service locator",
  CAA: "CAA – Certification authority",
};

const RECORD_TYPE_OPTIONS = SUPPORTED_DNS_RECORD_TYPES.map((type) => ({
  value: type,
  label: RECORD_TYPE_DESCRIPTIONS[type],
}));

interface FieldErrors {
  name?: string;
  ttl?: string;
  values?: string;
  comment?: string;
}

function areArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

export function DnsRecordFormModal({
  isOpen,
  mode,
  zoneId,
  zoneName,
  initialRecord = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: DnsRecordFormModalProps) {
  const formId = useId();
  const commentId = useId();

  const [nameInput, setNameInput] = useState("");
  const [recordType, setRecordType] = useState<DnsRecordType>("A");
  const [ttlInput, setTtlInput] = useState(String(DEFAULT_TTL));
  const [valueRows, setValueRows] = useState<RecordValueRow[]>([
    createEmptyValueRow("A"),
  ]);
  const [comment, setComment] = useState("");

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (mode === "edit" && initialRecord) {
      setNameInput(toRelativeRecordName(initialRecord.name, zoneName));
      setRecordType(initialRecord.record_type);
      setTtlInput(String(initialRecord.ttl));
      setValueRows(
        parseRecordValuesToRows(initialRecord.record_type, initialRecord.values)
      );
      setComment(initialRecord.comment);
    } else {
      setNameInput("");
      setRecordType("A");
      setTtlInput(String(DEFAULT_TTL));
      setValueRows([createEmptyValueRow("A")]);
      setComment("");
    }
    setFieldErrors({});
    setRowErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialRecord, zoneName]);

  const handleRecordTypeChange = (nextType: DnsRecordType) => {
    setRecordType(nextType);
    setRowErrors({});
    setFieldErrors((prev) => ({ ...prev, values: undefined, name: undefined }));
    setFormError(null);

    if (mode === "edit" && initialRecord && initialRecord.record_type === nextType) {
      setValueRows(parseRecordValuesToRows(nextType, initialRecord.values));
      return;
    }

    setValueRows([createEmptyValueRow(nextType)]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextFieldErrors: FieldErrors = {};

    const nameCheck = resolveRecordNameInput(nameInput, zoneName);
    if (nameCheck.error || !nameCheck.fqdn) {
      nextFieldErrors.name = nameCheck.error ?? "Enter a valid record name.";
    } else if (recordType === "CNAME" && nameCheck.isApex) {
      nextFieldErrors.name =
        "CNAME records are not allowed at the hosted zone apex.";
    }

    const ttlCheck = validateTtlInput(ttlInput);
    if (ttlCheck.error || ttlCheck.value === undefined) {
      nextFieldErrors.ttl = ttlCheck.error ?? "Enter a valid TTL.";
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_RECORD_COMMENT_LENGTH) {
      nextFieldErrors.comment = `Comment must be ${MAX_RECORD_COMMENT_LENGTH} characters or fewer.`;
    }

    const valuesCheck = serializeAndValidateRecordRows(recordType, valueRows);
    if (valuesCheck.error) {
      nextFieldErrors.values = valuesCheck.error;
    }
    const nextRowErrors = valuesCheck.rowErrors ?? {};

    setFieldErrors(nextFieldErrors);
    setRowErrors(nextRowErrors);

    if (
      Object.keys(nextFieldErrors).length > 0 ||
      Object.keys(nextRowErrors).length > 0 ||
      !nameCheck.fqdn ||
      ttlCheck.value === undefined ||
      !valuesCheck.values
    ) {
      return;
    }

    if (mode === "edit") {
      if (!initialRecord) {
        return;
      }

      const patch: UpdateDnsRecordPayload = {};
      if (nameCheck.fqdn !== initialRecord.name) {
        patch.name = nameCheck.fqdn;
      }
      if (recordType !== initialRecord.record_type) {
        patch.record_type = recordType;
      }
      if (ttlCheck.value !== initialRecord.ttl) {
        patch.ttl = ttlCheck.value;
      }
      if (!areArraysEqual(valuesCheck.values, initialRecord.values)) {
        patch.values = valuesCheck.values;
      }
      if (trimmedComment !== initialRecord.comment) {
        patch.comment = trimmedComment;
      }

      if (Object.keys(patch).length === 0) {
        setFormError("No changes to save.");
        return;
      }

      setIsSubmitting(true);
      try {
        const updated = await updateDnsRecord(zoneId, initialRecord.id, patch);
        onSuccess(updated);
      } catch (error: unknown) {
        if (error instanceof ApiError) {
          if (error.status === 401) {
            onUnauthorized?.();
          }
          setFormError(error.message);
        } else {
          setFormError(
            "Unable to update DNS record. Check your connection and try again."
          );
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createDnsRecord(zoneId, {
        name: nameCheck.fqdn,
        record_type: recordType,
        ttl: ttlCheck.value,
        values: valuesCheck.values,
        routing_policy: "simple",
        comment: trimmedComment,
      });
      onSuccess(created);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
        }
        setFormError(error.message);
      } else {
        setFormError(
          "Unable to create DNS record. Check your connection and try again."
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
      title={mode === "create" ? "Create DNS record" : "Edit DNS record"}
      description={`Configure a resource record set in ${zoneName}.`}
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
            {mode === "create" ? "Create record" : "Save changes"}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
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
          <div>
            {(() => {
              const trimmedName = nameInput.trim().toLowerCase().replace(/\.$/, "");
              const lowerZone = zoneName.trim().toLowerCase().replace(/\.$/, "");
              const hideZoneSuffix =
                trimmedName === "@" ||
                trimmedName === lowerZone ||
                trimmedName.endsWith(`.${lowerZone}`);
              return (
                <Input
                  label="Record name"
                  name="record_name"
                  placeholder="e.g., www (or @)"
                  helperText={`Leave blank or enter "@" for zone apex (${zoneName}), or enter a subdomain / full FQDN.`}
                  value={nameInput}
                  disabled={isSubmitting}
                  error={fieldErrors.name}
                  rightAdornment={
                    hideZoneSuffix ? undefined : (
                      <span className="max-w-36 truncate border-l border-[#d5dbdb] pl-2 font-mono text-[12px] text-[#545b64]">
                        .{zoneName}
                      </span>
                    )
                  }
                  className={hideZoneSuffix ? "" : "pr-40"}
                  onChange={(event) => {
                    setNameInput(event.target.value);
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                />
              );
            })()}
          </div>

          <Select
            label="Record type"
            name="record_type"
            required
            options={RECORD_TYPE_OPTIONS}
            value={recordType}
            disabled={isSubmitting}
            onChange={(event) =>
              handleRecordTypeChange(event.target.value as DnsRecordType)
            }
          />
        </div>

        {fieldErrors.values ? (
          <p role="alert" className="text-xs font-medium text-[#d13212]">
            {fieldErrors.values}
          </p>
        ) : null}

        <RecordValuesEditor
          recordType={recordType}
          rows={valueRows}
          rowErrors={rowErrors}
          disabled={isSubmitting}
          onChange={setValueRows}
          onClearRowError={(idx) =>
            setRowErrors((prev) => {
              if (!(idx in prev)) {
                return prev;
              }
              const copy = { ...prev };
              delete copy[idx];
              return copy;
            })
          }
          onRemoveRowError={(removedIdx) =>
            setRowErrors((prev) => {
              const entries = Object.entries(prev);
              if (entries.length === 0) {
                return prev;
              }
              const shifted: Record<number, string> = {};
              for (const [key, message] of entries) {
                const numericKey = Number(key);
                if (numericKey < removedIdx) {
                  shifted[numericKey] = message;
                } else if (numericKey > removedIdx) {
                  shifted[numericKey - 1] = message;
                }
              }
              return shifted;
            })
          }
        />

        <div className="grid grid-cols-1 gap-4 border-t border-[#eaeded] pt-4 sm:grid-cols-2">
          <Input
            label="TTL (seconds)"
            name="ttl"
            required
            inputMode="numeric"
            placeholder="300"
            helperText="Time to live in seconds (0 to 2147483647; default 300)."
            value={ttlInput}
            disabled={isSubmitting}
            error={fieldErrors.ttl}
            onChange={(event) => {
              setTtlInput(event.target.value);
              if (fieldErrors.ttl) {
                setFieldErrors((prev) => ({ ...prev, ttl: undefined }));
              }
            }}
          />

          <Input
            label="Routing policy"
            name="routing_policy"
            value="Simple routing"
            disabled
            helperText="Simple routing is used for all records in this console."
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor={commentId}
            className="text-[13px] leading-5 font-bold text-[#16191f]"
          >
            Comment
          </label>
          <textarea
            id={commentId}
            name="comment"
            rows={2}
            maxLength={MAX_RECORD_COMMENT_LENGTH}
            value={comment}
            disabled={isSubmitting}
            placeholder="Optional note for this record set"
            onChange={(event) => {
              setComment(event.target.value);
              if (fieldErrors.comment) {
                setFieldErrors((prev) => ({ ...prev, comment: undefined }));
              }
            }}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 text-[13px] text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25 disabled:cursor-not-allowed disabled:border-[#d5dbdb] disabled:bg-[#f2f3f3] disabled:text-[#545b64]"
          />
          {fieldErrors.comment ? (
            <p role="alert" className="text-[12px] font-medium text-[#d13212]">
              {fieldErrors.comment}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
