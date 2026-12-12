"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { Button, Input, Modal, Select } from "@/components/ui";
import { createHealthCheck, updateHealthCheck } from "./health-checks-api";
import type {
  HealthCheck,
  HealthCheckProtocol,
  HealthCheckStatus,
} from "./types";

export interface HealthCheckFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialCheck?: HealthCheck | null;
  onClose: () => void;
  onSuccess: (hc: HealthCheck) => void;
  onUnauthorized?: () => void;
}

const PROTOCOL_OPTIONS = [
  { value: "HTTPS", label: "HTTPS" },
  { value: "HTTP", label: "HTTP" },
  { value: "TCP", label: "TCP" },
] as const;

const INTERVAL_OPTIONS = [
  { value: "30", label: "Standard (30 seconds)" },
  { value: "10", label: "Fast (10 seconds)" },
] as const;

const STATUS_OPTIONS = [
  { value: "healthy", label: "Healthy (simulated)" },
  { value: "unhealthy", label: "Unhealthy (simulated)" },
  { value: "impaired", label: "Impaired (simulated)" },
] as const;

export function HealthCheckFormModal({
  isOpen,
  mode,
  initialCheck = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: HealthCheckFormModalProps) {
  const formId = useId();
  const commentId = useId();

  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<HealthCheckProtocol>("HTTPS");
  const [endpoint, setEndpoint] = useState("");
  const [port, setPort] = useState("443");
  const [path, setPath] = useState("/health");
  const [intervalSeconds, setIntervalSeconds] = useState<10 | 30>(30);
  const [failureThreshold, setFailureThreshold] = useState("3");
  const [status, setStatus] = useState<HealthCheckStatus>("healthy");
  const [comment, setComment] = useState("");

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    endpoint?: string;
    port?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (mode === "edit" && initialCheck) {
      setName(initialCheck.name);
      setProtocol(initialCheck.protocol);
      setEndpoint(initialCheck.endpoint);
      setPort(String(initialCheck.port));
      setPath(initialCheck.path);
      setIntervalSeconds(initialCheck.interval_seconds);
      setFailureThreshold(String(initialCheck.failure_threshold));
      setStatus(initialCheck.status);
      setComment(initialCheck.comment);
    } else {
      setName("");
      setProtocol("HTTPS");
      setEndpoint("");
      setPort("443");
      setPath("/health");
      setIntervalSeconds(30);
      setFailureThreshold("3");
      setStatus("healthy");
      setComment("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, mode, initialCheck]);

  const handleProtocolChange = (next: HealthCheckProtocol) => {
    setProtocol(next);
    if (mode === "create") {
      if (next === "HTTP" && port === "443") {
        setPort("80");
      } else if (next === "HTTPS" && port === "80") {
        setPort("443");
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const errors: { name?: string; endpoint?: string; port?: string } = {};

    if (!name.trim()) {
      errors.name = "Health check name is required.";
    }
    if (!endpoint.trim()) {
      errors.endpoint = "Endpoint domain or IP is required.";
    }
    const parsedPort = Number(port);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      errors.port = "Port must be between 1 and 65535.";
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const parsedThreshold = Math.min(
      10,
      Math.max(1, Number(failureThreshold) || 3)
    );

    setIsSubmitting(true);
    try {
      if (mode === "edit" && initialCheck) {
        const updated = await updateHealthCheck(initialCheck.id, {
          name: name.trim(),
          protocol,
          endpoint: endpoint.trim(),
          port: parsedPort,
          path: protocol === "TCP" ? "" : path.trim() || "/",
          interval_seconds: intervalSeconds,
          failure_threshold: parsedThreshold,
          status,
          comment: comment.trim(),
        });
        onSuccess(updated);
      } else {
        const created = await createHealthCheck({
          name: name.trim(),
          protocol,
          endpoint: endpoint.trim(),
          port: parsedPort,
          path: protocol === "TCP" ? "" : path.trim() || "/",
          interval_seconds: intervalSeconds,
          failure_threshold: parsedThreshold,
          status,
          comment: comment.trim(),
        });
        onSuccess(created);
      }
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
        setFormError("Unable to save health check. Please try again.");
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
      title={mode === "create" ? "Create health check" : "Edit health check"}
      description="Configure simulated endpoint probing parameters and health status."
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
            {mode === "create" ? "Create health check" : "Save changes"}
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
            label="Name"
            name="name"
            required
            placeholder="primary-api-health"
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

          <Select
            label="Protocol"
            name="protocol"
            required
            options={PROTOCOL_OPTIONS}
            value={protocol}
            disabled={isSubmitting}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "HTTP" || val === "HTTPS" || val === "TCP") {
                handleProtocolChange(val);
              }
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Endpoint (domain name or IP)"
              name="endpoint"
              required
              placeholder="api.example.com"
              value={endpoint}
              disabled={isSubmitting}
              error={fieldErrors.endpoint}
              onChange={(e) => {
                setEndpoint(e.target.value);
                if (fieldErrors.endpoint) {
                  setFieldErrors((prev) => ({ ...prev, endpoint: undefined }));
                }
              }}
            />
          </div>

          <Input
            label="Port"
            name="port"
            type="number"
            min={1}
            max={65535}
            required
            value={port}
            disabled={isSubmitting}
            error={fieldErrors.port}
            onChange={(e) => {
              setPort(e.target.value);
              if (fieldErrors.port) {
                setFieldErrors((prev) => ({ ...prev, port: undefined }));
              }
            }}
          />
        </div>

        {protocol !== "TCP" ? (
          <Input
            label="Path"
            name="path"
            placeholder="/health"
            value={path}
            disabled={isSubmitting}
            onChange={(e) => setPath(e.target.value)}
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Select
            label="Request interval"
            name="interval_seconds"
            options={INTERVAL_OPTIONS}
            value={String(intervalSeconds)}
            disabled={isSubmitting}
            onChange={(e) =>
              setIntervalSeconds(e.target.value === "10" ? 10 : 30)
            }
          />

          <Input
            label="Failure threshold"
            name="failure_threshold"
            type="number"
            min={1}
            max={10}
            value={failureThreshold}
            disabled={isSubmitting}
            onChange={(e) => setFailureThreshold(e.target.value)}
          />

          <Select
            label="Simulated status"
            name="status"
            options={STATUS_OPTIONS}
            value={status}
            disabled={isSubmitting}
            onChange={(e) => {
              const val = e.target.value;
              if (
                val === "healthy" ||
                val === "unhealthy" ||
                val === "impaired"
              ) {
                setStatus(val);
              }
            }}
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
            placeholder="Optional notes for this health check"
            onChange={(e) => setComment(e.target.value)}
            className="block w-full rounded-[8px] border border-[#879596] bg-white px-3 py-2 text-[13px] text-[#16191f] placeholder:italic placeholder:text-[#687078] focus:border-[#0972d3] focus:outline-none focus:ring-2 focus:ring-[#0972d3]/25"
          />
        </div>
      </form>
    </Modal>
  );
}
