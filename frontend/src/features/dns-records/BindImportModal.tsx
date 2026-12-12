"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  Upload,
  XCircle,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Badge, Button, Modal } from "@/components/ui";
import { importBindZone } from "./dns-records-api";
import type { BindImportResponse } from "./types";

export interface BindImportModalProps {
  isOpen: boolean;
  zoneId: string;
  zoneName: string;
  onClose: () => void;
  onImported: (result: BindImportResponse) => void;
  onUnauthorized?: () => void;
}

interface BindPreviewSnapshot {
  content: string;
  skipConflicts: boolean;
  result: BindImportResponse;
}

function buildSampleBindFile(zoneName: string): string {
  return `; Sample BIND zone file for ${zoneName}
$ORIGIN ${zoneName}.
$TTL 300

@       300  IN  A      203.0.113.10
@       300  IN  AAAA   2001:db8::10
www     300  IN  CNAME  app.${zoneName}.
@       3600 IN  MX     10 mail.${zoneName}.
@       300  IN  TXT    "v=spf1 include:_spf.${zoneName} ~all"
@       300  IN  CAA    0 issue "letsencrypt.org"
`;
}

export function BindImportModal({
  isOpen,
  zoneId,
  zoneName,
  onClose,
  onImported,
  onUnauthorized,
}: BindImportModalProps) {
  const textareaId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [skipConflicts, setSkipConflicts] = useState(true);

  const [previewSnapshot, setPreviewSnapshot] =
    useState<BindPreviewSnapshot | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  // Monotonic sequence counters to guarantee stale preview or file-read responses are rejected
  const inputVersionRef = useRef(0);
  const previewSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      previewSeqRef.current += 1;
      inputVersionRef.current += 1;
    };
  }, []);

  const invalidatePreview = () => {
    inputVersionRef.current += 1;
    previewSeqRef.current += 1;
    setPreviewSnapshot(null);
    setApiError(null);
    setIsPreviewing(false);
  };

  const applyContentChange = (nextContent: string, nextFileName?: string | null) => {
    invalidatePreview();
    setContent(nextContent);
    if (nextFileName !== undefined) {
      setFileName(nextFileName);
    }
  };

  const handleFileRead = async (file: File) => {
    if (isImporting) {
      return;
    }
    invalidatePreview();
    const readVersion = inputVersionRef.current;
    try {
      const text = await file.text();
      if (!isMountedRef.current || inputVersionRef.current !== readVersion) {
        return;
      }
      setContent(text);
      setFileName(file.name);
    } catch {
      if (!isMountedRef.current || inputVersionRef.current !== readVersion) {
        return;
      }
      setApiError("Could not read the selected file. Please try again.");
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleFileRead(file);
    }
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isImporting) {
      return;
    }
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileRead(file);
    }
  };

  const handlePreview = async () => {
    if (isPreviewing || isImporting) {
      return;
    }
    const trimmed = content.trim();
    if (!trimmed) {
      setApiError("Upload or paste a BIND zone file before previewing.");
      return;
    }

    const snapshotContent = content;
    const snapshotSkipConflicts = skipConflicts;
    const capturedVersion = inputVersionRef.current;
    const requestSeq = ++previewSeqRef.current;

    setApiError(null);
    setPreviewSnapshot(null);
    setIsPreviewing(true);
    try {
      const result = await importBindZone(zoneId, {
        content: snapshotContent,
        dry_run: true,
        skip_conflicts: snapshotSkipConflicts,
      });
      if (
        !isMountedRef.current ||
        requestSeq !== previewSeqRef.current ||
        capturedVersion !== inputVersionRef.current
      ) {
        return;
      }
      setPreviewSnapshot({
        content: snapshotContent,
        skipConflicts: snapshotSkipConflicts,
        result,
      });
    } catch (error: unknown) {
      if (
        !isMountedRef.current ||
        requestSeq !== previewSeqRef.current ||
        capturedVersion !== inputVersionRef.current
      ) {
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
          return;
        }
        setApiError(error.message);
      } else {
        setApiError("Unable to parse the BIND zone file. Please try again.");
      }
    } finally {
      if (isMountedRef.current && requestSeq === previewSeqRef.current) {
        setIsPreviewing(false);
      }
    }
  };

  const hasMatchingPreview =
    previewSnapshot !== null &&
    previewSnapshot.content === content &&
    previewSnapshot.skipConflicts === skipConflicts;
  const preview = hasMatchingPreview ? previewSnapshot.result : null;

  const hasStrictBlockingIssues =
    !skipConflicts &&
    preview !== null &&
    (preview.conflict_count > 0 ||
      preview.invalid_count > 0 ||
      preview.errors.length > 0);

  const canImport =
    hasMatchingPreview &&
    preview !== null &&
    preview.ready_count > 0 &&
    !hasStrictBlockingIssues &&
    !isPreviewing &&
    !isImporting;

  const handleImport = async () => {
    if (!canImport || !previewSnapshot) {
      return;
    }

    const { content: verifiedContent, skipConflicts: verifiedSkipConflicts } =
      previewSnapshot;
    const capturedVersion = inputVersionRef.current;

    setApiError(null);
    setIsImporting(true);
    try {
      const result = await importBindZone(zoneId, {
        content: verifiedContent,
        dry_run: false,
        skip_conflicts: verifiedSkipConflicts,
      });
      if (!isMountedRef.current || capturedVersion !== inputVersionRef.current) {
        return;
      }
      onImported(result);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 401) {
          onUnauthorized?.();
          return;
        }
        setApiError(error.message);
      } else {
        setApiError("Failed to import DNS records. Please try again.");
      }
    } finally {
      if (isMountedRef.current) {
        setIsImporting(false);
      }
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isImporting) {
          onClose();
        }
      }}
      title="Import zone file"
      description={`Upload or paste a BIND zone file to validate and import records into ${zoneName}.`}
      size="lg"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={isImporting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            loading={isPreviewing}
            disabled={isPreviewing || isImporting || !content.trim()}
            onClick={() => void handlePreview()}
          >
            Preview records
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={isImporting}
            disabled={!canImport}
            onClick={() => void handleImport()}
          >
            {preview && preview.ready_count > 0
              ? `Import ${preview.ready_count} valid ${
                  preview.ready_count === 1 ? "record" : "records"
                }`
              : "Import records"}
          </Button>
        </>
      }
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-0.5">
        {/* File Upload Dropzone */}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isImporting) {
              setIsDragging(true);
            }
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-between gap-3 rounded-[4px] border border-dashed px-4 py-3.5 transition-colors sm:flex-row ${
            isDragging
              ? "border-[#0972d3] bg-[#f2f8fd]"
              : "border-[#879596] bg-[#fafafa]"
          }`}
        >
          <div className="flex items-center gap-3">
            <FileCode2
              className="h-5 w-5 shrink-0 text-[#0972d3]"
              aria-hidden="true"
            />
            <div>
              <p className="text-[13px] font-semibold text-[#16191f]">
                {fileName
                  ? `Loaded file: ${fileName}`
                  : "Upload a BIND (.zone) file or drag and drop here"}
              </p>
              <p className="text-[12px] text-[#545b64]">
                Supports $ORIGIN, $TTL, multi-line records, and all 9 record
                types (A, AAAA, CNAME, TXT, MX, NS, PTR, SRV, CAA).
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".zone,.txt,.db,.bind,text/plain"
              aria-label="Upload BIND zone file"
              disabled={isImporting}
              onChange={handleFileChange}
              className="sr-only"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isImporting}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Choose file
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isImporting}
              onClick={() => {
                applyContentChange(
                  buildSampleBindFile(zoneName),
                  `${zoneName}.zone (sample)`
                );
              }}
            >
              Load sample
            </Button>
          </div>
        </div>

        {/* BIND Content Textarea */}
        <div>
          <label
            htmlFor={textareaId}
            className="mb-1 block text-[13px] font-bold text-[#16191f]"
          >
            Zone file contents
          </label>
          <textarea
            id={textareaId}
            rows={7}
            value={content}
            disabled={isImporting}
            onChange={(event) => {
              applyContentChange(event.target.value);
            }}
            placeholder={`$ORIGIN ${zoneName}.\n$TTL 300\n@   IN  A   203.0.113.10\nwww IN  CNAME app.${zoneName}.`}
            className="block w-full rounded-[3px] border border-[#879596] bg-white p-2.5 font-mono text-[12px] leading-5 text-[#16191f] placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-1 focus:ring-[#0972d3] disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        {/* Conflict handling option */}
        <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#16191f]">
          <input
            type="checkbox"
            checked={skipConflicts}
            disabled={isImporting}
            onChange={(event) => {
              invalidatePreview();
              setSkipConflicts(event.target.checked);
            }}
            className="h-3.5 w-3.5 cursor-pointer accent-[#0972d3] disabled:cursor-not-allowed"
          />
          <span>
            Skip conflicting or invalid entries and import remaining valid
            records
          </span>
        </label>

        {/* API Error Banner */}
        {apiError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[3px] border border-[#d13212] bg-[#fdf3f1] px-3 py-2.5 text-[12px] text-[#16191f]"
          >
            <XCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d13212]"
              aria-hidden="true"
            />
            <span>{apiError}</span>
          </div>
        ) : null}

        {/* Preview Summary & Tables */}
        {preview ? (
          <div className="space-y-3 border-t border-[#eaeded] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                Ready to import: {preview.ready_count}
              </Badge>
              {preview.conflict_count > 0 ? (
                <Badge variant="warning">
                  Conflicts: {preview.conflict_count}
                </Badge>
              ) : null}
              {preview.errors.length > 0 ? (
                <Badge variant="danger">Errors: {preview.errors.length}</Badge>
              ) : null}
              {preview.warnings.length > 0 ? (
                <Badge variant="neutral">
                  Warnings: {preview.warnings.length}
                </Badge>
              ) : null}
            </div>

            {preview.errors.length > 0 ? (
              <div
                role="alert"
                className="rounded-[3px] border border-[#d13212] bg-[#fdf3f1] p-3 text-[12px] text-[#16191f]"
              >
                <p className="font-bold text-[#d13212]">
                  Validation errors ({preview.errors.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {preview.errors.map((err, idx) => (
                    <li key={`${err.line}-${idx}`}>
                      <span className="font-mono font-semibold">
                        Line {err.line}:
                      </span>{" "}
                      {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preview.warnings.length > 0 ? (
              <div className="rounded-[3px] border border-[#8d6605] bg-[#fffce9] p-3 text-[12px] text-[#16191f]">
                <p className="flex items-center gap-1.5 font-bold text-[#8d6605]">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Warnings ({preview.warnings.length})</span>
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {preview.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preview.records.length > 0 ? (
              <div className="overflow-x-auto rounded-[4px] border border-[#d5dbdb]">
                <table className="min-w-full border-collapse text-left text-[12px]">
                  <thead className="border-b border-[#d5dbdb] bg-[#fafafa] text-[#545b64]">
                    <tr>
                      <th className="px-3 py-2 font-bold">Status</th>
                      <th className="px-3 py-2 font-bold">Record name</th>
                      <th className="px-3 py-2 font-bold">Type</th>
                      <th className="px-3 py-2 font-bold">TTL</th>
                      <th className="px-3 py-2 font-bold">Values</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eaeded] bg-white">
                    {preview.records.map((rec, idx) => (
                      <tr key={`${rec.name}-${rec.record_type}-${idx}`}>
                        <td className="px-3 py-2 align-top whitespace-nowrap">
                          {rec.status === "ready" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#037f0c]">
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Ready
                            </span>
                          ) : rec.status === "conflict" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#8d6605]">
                              <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Conflict
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#d13212]">
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Invalid
                            </span>
                          )}
                          {rec.reason ? (
                            <p className="mt-0.5 max-w-[200px] whitespace-normal text-[11px] text-[#545b64]">
                              {rec.reason}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 align-top font-mono font-semibold text-[#16191f]">
                          {rec.name}
                        </td>
                        <td className="px-3 py-2 align-top font-mono font-bold text-[#16191f]">
                          {rec.record_type}
                        </td>
                        <td className="px-3 py-2 align-top tabular-nums text-[#16191f]">
                          {rec.ttl}
                        </td>
                        <td className="px-3 py-2 align-top font-mono text-[#16191f]">
                          <ul className="space-y-0.5">
                            {rec.values.map((val, vIdx) => (
                              <li key={vIdx} className="break-all">
                                {val}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-[12px] text-[#545b64]">
                No importable DNS records were found in the zone file.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
