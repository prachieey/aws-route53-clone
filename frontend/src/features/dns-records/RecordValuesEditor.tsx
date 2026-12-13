"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import type { CaaTag, DnsRecordType, RecordValueRow } from "./types";
import { SUPPORTED_CAA_TAGS } from "./types";
import { createEmptyValueRow, MAX_RECORD_VALUES } from "./validation";

export interface RecordValuesEditorProps {
  recordType: DnsRecordType;
  rows: readonly RecordValueRow[];
  rowErrors: Readonly<Record<number, string>>;
  disabled?: boolean;
  onChange: (nextRows: RecordValueRow[]) => void;
  onClearRowError: (index: number) => void;
  onRemoveRowError?: (index: number) => void;
}

const SIMPLE_META: Record<
  Exclude<DnsRecordType, "MX" | "SRV" | "CAA">,
  { label: string; placeholder: string; helperText: string }
> = {
  A: {
    label: "IPv4 address",
    placeholder: "203.0.113.10",
    helperText: "Enter one IPv4 address per row (e.g., 203.0.113.10).",
  },
  AAAA: {
    label: "IPv6 address",
    placeholder: "2001:db8::1",
    helperText: "Enter one IPv6 address per row (e.g., 2001:db8::1).",
  },
  CNAME: {
    label: "Target domain name",
    placeholder: "target.example.net",
    helperText:
      "CNAME records require exactly one canonical target domain and cannot be placed at the zone apex.",
  },
  TXT: {
    label: "Text value",
    placeholder: '"v=spf1 ~all"',
    helperText:
      'Printable ASCII up to 255 bytes per unquoted string, or space-separated quoted chunks ("chunk1" "chunk2") up to 4096 bytes.',
  },
  NS: {
    label: "Nameserver domain",
    placeholder: "ns1.example.net",
    helperText: "Enter one authoritative nameserver FQDN per row.",
  },
  PTR: {
    label: "Pointer domain",
    placeholder: "host.example.com",
    helperText: "Enter one pointer target FQDN per row.",
  },
};

const CAA_TAG_OPTIONS = SUPPORTED_CAA_TAGS.map((tag) => ({
  value: tag,
  label: tag,
}));

export function RecordValuesEditor({
  recordType,
  rows,
  rowErrors,
  disabled = false,
  onChange,
  onClearRowError,
  onRemoveRowError,
}: RecordValuesEditorProps) {
  const canAddMore = recordType !== "CNAME" && rows.length < MAX_RECORD_VALUES;

  const updateRow = (index: number, nextRow: RecordValueRow) => {
    const updated = rows.map((row, i) => (i === index ? nextRow : row));
    onChange(updated);
    onClearRowError(index);
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) {
      return;
    }
    onChange(rows.filter((_, i) => i !== index));
    if (onRemoveRowError) {
      onRemoveRowError(index);
    } else {
      onClearRowError(index);
    }
  };

  const addRow = () => {
    if (!canAddMore) {
      return;
    }
    onChange([...rows, createEmptyValueRow(recordType)]);
  };

  const sectionHint =
    recordType === "MX"
      ? "Priority (0–65535; lower is preferred) and mail server FQDN."
      : recordType === "SRV"
        ? "Priority, weight, port (0–65535), and target FQDN (or '.' for service unavailable)."
        : recordType === "CAA"
          ? "Flags (0–255), tag (issue, issuewild, iodef), and CA domain / reporting URI."
          : SIMPLE_META[recordType].helperText;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-sm font-semibold text-[#16191f]">
            Value{recordType === "CNAME" ? "" : "s"}
            <span className="ml-1 text-[#d13212]" aria-hidden="true">
              *
            </span>
          </span>
          <p className="mt-0.5 text-xs text-[#545b64]">{sectionHint}</p>
        </div>

        {canAddMore ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            disabled={disabled}
            onClick={addRow}
          >
            Add value
          </Button>
        ) : null}
      </div>

      <div className="space-y-2.5">
        {rows.map((row, index) => {
          const rowError = rowErrors[index];
          const rowNum = index + 1;
          const isStructured = row.kind !== "simple";

          return (
            <div
              key={index}
              className={
                isStructured
                  ? "rounded-[8px] border border-[#eaeded] bg-[#fafafa] p-3"
                  : ""
              }
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {row.kind === "mx" ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Input
                        label={`Priority #${rowNum}`}
                        name={`mx_priority_${index}`}
                        inputMode="numeric"
                        placeholder="10"
                        value={row.priority}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, priority: e.target.value })
                        }
                      />
                      <div className="sm:col-span-2">
                        <Input
                          label={`Mail server #${rowNum}`}
                          name={`mx_target_${index}`}
                          placeholder="mail.example.com"
                          value={row.target}
                          disabled={disabled}
                          onChange={(e) =>
                            updateRow(index, { ...row, target: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ) : row.kind === "srv" ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <Input
                        label={`Priority #${rowNum}`}
                        name={`srv_priority_${index}`}
                        inputMode="numeric"
                        placeholder="10"
                        value={row.priority}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, priority: e.target.value })
                        }
                      />
                      <Input
                        label={`Weight #${rowNum}`}
                        name={`srv_weight_${index}`}
                        inputMode="numeric"
                        placeholder="60"
                        value={row.weight}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, weight: e.target.value })
                        }
                      />
                      <Input
                        label={`Port #${rowNum}`}
                        name={`srv_port_${index}`}
                        inputMode="numeric"
                        placeholder="5060"
                        value={row.port}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, port: e.target.value })
                        }
                      />
                      <Input
                        label={`Target #${rowNum}`}
                        name={`srv_target_${index}`}
                        placeholder="sip.example.com"
                        value={row.target}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, target: e.target.value })
                        }
                      />
                    </div>
                  ) : row.kind === "caa" ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <Input
                        label={`Flags #${rowNum}`}
                        name={`caa_flags_${index}`}
                        inputMode="numeric"
                        placeholder="0"
                        value={row.flags}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, { ...row, flags: e.target.value })
                        }
                      />
                      <Select
                        label={`Tag #${rowNum}`}
                        name={`caa_tag_${index}`}
                        options={CAA_TAG_OPTIONS}
                        value={row.tag}
                        disabled={disabled}
                        onChange={(e) =>
                          updateRow(index, {
                            ...row,
                            tag: e.target.value as CaaTag,
                          })
                        }
                      />
                      <div className="sm:col-span-2">
                        <Input
                          label={`CAA value #${rowNum}`}
                          name={`caa_value_${index}`}
                          placeholder={
                            row.tag === "iodef"
                              ? "mailto:security@example.com"
                              : "letsencrypt.org"
                          }
                          value={row.value}
                          disabled={disabled}
                          onChange={(e) =>
                            updateRow(index, { ...row, value: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <Input
                      label={
                        rows.length > 1
                          ? `${SIMPLE_META[recordType as Exclude<DnsRecordType, "MX" | "SRV" | "CAA">].label} #${rowNum}`
                          : SIMPLE_META[recordType as Exclude<DnsRecordType, "MX" | "SRV" | "CAA">].label
                      }
                      name={`record_value_${index}`}
                      placeholder={
                        SIMPLE_META[
                          recordType as Exclude<DnsRecordType, "MX" | "SRV" | "CAA">
                        ].placeholder
                      }
                      value={row.value}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(index, { kind: "simple", value: e.target.value })
                      }
                    />
                  )}
                </div>

                {rows.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    aria-label={`Remove value ${rowNum}`}
                    className="mt-6 text-[#d13212] hover:bg-[#fdf3f1]"
                    onClick={() => removeRow(index)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>

              {rowError ? (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-[#d13212]"
                >
                  {rowError}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
