import type { HostedZoneType } from "./types";

const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_OCTET_RE = /^(?:0|[1-9]\d{0,2})$/;
const MAX_FQDN_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;
export const MAX_COMMENT_LENGTH = 1024;

export function isIpv4Literal(value: string): boolean {
  let candidate = value.trim();
  if (candidate.endsWith(".") && !candidate.endsWith("..")) {
    candidate = candidate.slice(0, -1);
  }
  const parts = candidate.split(".");
  if (parts.length !== 4) {
    return false;
  }
  return parts.every((part) => {
    if (!IPV4_OCTET_RE.test(part)) {
      return false;
    }
    const num = Number(part);
    return num >= 0 && num <= 255;
  });
}

export function validateHostedZoneName(raw: string): {
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: "Domain name is required." };
  }
  if (trimmed.endsWith("..")) {
    return { error: "Domain name cannot end with multiple dots." };
  }

  let candidate = trimmed;
  if (candidate.endsWith(".")) {
    candidate = candidate.slice(0, -1);
  }
  candidate = candidate.toLowerCase();

  if (candidate.length < 3 || candidate.length > MAX_FQDN_LENGTH) {
    return { error: "Domain name must be between 3 and 253 characters." };
  }

  if (isIpv4Literal(candidate)) {
    return { error: "IPv4 address literals are not valid Hosted Zone domains." };
  }

  const labels = candidate.split(".");
  if (labels.length < 2) {
    return { error: "Enter a valid FQDN (for example, example.com)." };
  }

  for (const label of labels) {
    if (!label || label.length > MAX_LABEL_LENGTH) {
      return {
        error: "Each domain label must be between 1 and 63 characters.",
      };
    }
    if (!HOSTNAME_LABEL_RE.test(label)) {
      return {
        error:
          "Domain labels may only contain letters, digits, and interior hyphens.",
      };
    }
  }

  return { normalized: candidate };
}

export function validateHostedZoneComment(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    return `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer.`;
  }
  return undefined;
}

export function validateHostedZoneType(raw: string): raw is HostedZoneType {
  return raw === "public" || raw === "private";
}
