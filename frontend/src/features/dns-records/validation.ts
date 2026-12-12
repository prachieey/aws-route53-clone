import { isIpv4Literal } from "@/features/hosted-zones";
import type {
  CaaTag,
  CaaValueRow,
  DnsRecordType,
  MxValueRow,
  RecordValueRow,
  SrvValueRow,
} from "./types";
import { SUPPORTED_CAA_TAGS } from "./types";

export const MIN_TTL = 0;
export const MAX_TTL = 2_147_483_647;
export const DEFAULT_TTL = 300;
export const MAX_RECORD_VALUES = 100;
export const MAX_RECORD_COMMENT_LENGTH = 1024;
export const MAX_TXT_CHUNK_BYTES = 255;
export const MAX_TXT_TOTAL_BYTES = 4096;
const MAX_MAILTO_COMPONENT_LENGTH = 2048;
const MAX_MAILTO_DECODE_PASSES = 8;

const STRICT_UINT_RE = /^(?:0|[1-9][0-9]*)$/;
const RECORD_LABEL_RE = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/;
const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const CAA_VALUE_RE = /^\s*(\S+)\s+([A-Za-z0-9]+)\s+"(.*)"\s*$/;
const CAA_PARAM_RE = /^[A-Za-z0-9-]+=\S+$/;
const INVALID_PERCENT_ESCAPE_RE = /%(?![0-9A-Fa-f]{2})/;
const FORBIDDEN_URI_CHARS_RE = /[<>"`{}|\\^]/;
const EMAIL_ATEXT_ATOM_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+$/;
const MAILTO_HNAME_RE = /^[A-Za-z0-9-]+$/;

function parseUintInRange(
  raw: string,
  fieldName: string,
  min: number,
  max: number
): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (!STRICT_UINT_RE.test(trimmed)) {
    return {
      error: `${fieldName} must be an integer between ${min} and ${max}.`,
    };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { error: `${fieldName} must be between ${min} and ${max}.` };
  }
  return { value: num };
}

export function validateTtlInput(raw: string): {
  value?: number;
  error?: string;
} {
  return parseUintInRange(raw, "TTL", MIN_TTL, MAX_TTL);
}

function isStrictIpv4(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.endsWith(".")) {
    return false;
  }
  return isIpv4Literal(trimmed);
}

function isValidTargetFqdn(
  raw: string,
  allowUnderscores: boolean,
  minLabels = 2
): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.endsWith("..") || trimmed.startsWith(".")) {
    return false;
  }
  const candidate = (
    trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed
  ).toLowerCase();
  if (!candidate || candidate.length > 253 || isIpv4Literal(candidate)) {
    return false;
  }
  const labels = candidate.split(".");
  if (labels.length < minLabels) {
    return false;
  }
  const re = allowUnderscores ? RECORD_LABEL_RE : HOSTNAME_LABEL_RE;
  return labels.every(
    (label) => label.length >= 1 && label.length <= 63 && re.test(label)
  );
}

/**
 * Validate and canonicalize an IPv6 address per RFC 5952 (matching Python
 * `str(ipaddress.IPv6Address(...))`). Embedded IPv4 notation is only permitted
 * in the terminal position of the address and without a trailing dot.
 */
export function canonicalizeIpv6(raw: string): string | null {
  const candidate = raw.trim();
  if (
    !candidate ||
    /\s/.test(candidate) ||
    candidate.includes("%") ||
    candidate.includes("/") ||
    candidate.endsWith(".") ||
    !candidate.includes(":")
  ) {
    return null;
  }

  const doubleColonParts = candidate.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const hexGroupRe = /^[0-9a-fA-F]{1,4}$/;
  const parseSide = (side: string, allowTerminalIpv4: boolean): number[] | null => {
    if (!side) {
      return [];
    }
    const tokens = side.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i] ?? "";
      if (!token) {
        return null;
      }
      if (token.includes(".")) {
        if (!allowTerminalIpv4 || i !== tokens.length - 1) {
          return null;
        }
        if (!isStrictIpv4(token)) {
          return null;
        }
        const octets = token.split(".").map(Number);
        groups.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0));
        groups.push(((octets[2] ?? 0) << 8) | (octets[3] ?? 0));
      } else if (hexGroupRe.test(token)) {
        groups.push(Number.parseInt(token, 16));
      } else {
        return null;
      }
    }
    return groups;
  };

  let groups: number[];
  if (doubleColonParts.length === 1) {
    const parsed = parseSide(doubleColonParts[0] ?? "", true);
    if (!parsed || parsed.length !== 8) {
      return null;
    }
    groups = parsed;
  } else {
    const left = parseSide(doubleColonParts[0] ?? "", false);
    const right = parseSide(doubleColonParts[1] ?? "", true);
    if (!left || !right || left.length + right.length >= 8) {
      return null;
    }
    const zeroCount = 8 - (left.length + right.length);
    groups = [...left, ...new Array<number>(zeroCount).fill(0), ...right];
  }

  // Find longest run of >= 2 consecutive zeros for RFC 5952 compression
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i += 1) {
    if (groups[i] === 0) {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen += 1;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  const hex = groups.map((g) => g.toString(16));
  if (bestLen < 2) {
    return hex.join(":");
  }
  const before = hex.slice(0, bestStart).join(":");
  const after = hex.slice(bestStart + bestLen).join(":");
  return `${before}::${after}`;
}

export function isValidIpv6Literal(raw: string): boolean {
  return canonicalizeIpv6(raw) !== null;
}

export function toRelativeRecordName(fqdn: string, zoneName: string): string {
  const normFqdn = fqdn.trim().toLowerCase().replace(/\.$/, "");
  const normZone = zoneName.trim().toLowerCase().replace(/\.$/, "");
  if (normFqdn === normZone) {
    return "@";
  }
  const suffix = `.${normZone}`;
  if (normFqdn.endsWith(suffix)) {
    return normFqdn.slice(0, -suffix.length);
  }
  return normFqdn;
}

/**
 * Unambiguously resolve a record name input for `zoneName`:
 * - Empty string or `@` -> zone apex (`zoneName`).
 * - Single relative label (no dots, e.g. `api`, `*`, `_dmarc`) -> `<label>.<zoneName>`.
 * - Underscore-only relative service labels (e.g. `_sip._tcp`) -> `<labels>.<zoneName>`.
 * - In-zone FQDN (equal to `zoneName` or ending in `.<zoneName>`, optional single trailing dot) -> normalized FQDN.
 * - Any other multi-label input (e.g. `api.other.com` or `api.other.com.`) -> rejected as out-of-zone.
 */
export function resolveRecordNameInput(
  rawInput: string,
  zoneName: string
): { fqdn?: string; isApex?: boolean; error?: string } {
  const canonicalZone = zoneName.trim().toLowerCase().replace(/\.$/, "");
  const trimmed = rawInput.trim();

  if (!trimmed || trimmed === "@") {
    return { fqdn: canonicalZone, isApex: true };
  }
  if (trimmed.endsWith("..")) {
    return { error: "Record name cannot end with multiple dots." };
  }
  if (trimmed.startsWith(".")) {
    return { error: "Record name cannot start with a dot." };
  }

  const hadTrailingDot = trimmed.endsWith(".");
  const withoutDot = (
    hadTrailingDot ? trimmed.slice(0, -1) : trimmed
  ).toLowerCase();

  let fullName: string;
  if (
    withoutDot === canonicalZone ||
    withoutDot.endsWith(`.${canonicalZone}`)
  ) {
    fullName = withoutDot;
  } else if (hadTrailingDot) {
    return {
      error: `Record name "${withoutDot}" must belong to hosted zone "${canonicalZone}".`,
    };
  } else if (!withoutDot.includes(".")) {
    // Unambiguous single relative label (e.g. "api", "*", "_dmarc")
    fullName = `${withoutDot}.${canonicalZone}`;
  } else {
    const inputLabels = withoutDot.split(".");
    const isUnderscoreServicePrefix =
      inputLabels.every((lbl) => lbl.startsWith("_")) &&
      inputLabels.every((lbl) => lbl.length >= 2 && RECORD_LABEL_RE.test(lbl));

    if (isUnderscoreServicePrefix) {
      fullName = `${withoutDot}.${canonicalZone}`;
    } else {
      return {
        error: `Record name "${withoutDot}" must belong to hosted zone "${canonicalZone}". Use a single relative label or a full name ending in ".${canonicalZone}".`,
      };
    }
  }

  if (fullName.length > 253) {
    return { error: "Record name cannot exceed 253 characters." };
  }

  const labels = fullName.split(".");
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i] ?? "";
    if (!label || label.length > 63) {
      return { error: "Each DNS label must be between 1 and 63 characters." };
    }
    if (label === "*") {
      if (i !== 0) {
        return { error: "Wildcard '*' is only allowed as the leftmost label." };
      }
      continue;
    }
    if (!RECORD_LABEL_RE.test(label)) {
      return {
        error:
          "Record labels may only contain letters, digits, underscores, and interior hyphens.",
      };
    }
  }

  return {
    fqdn: fullName,
    isApex: fullName === canonicalZone,
  };
}

function encodeTxtChunk(text: string): string {
  const escaped = text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function ensurePrintableAscii(text: string, context: string): string | null {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return `${context} must contain only printable ASCII characters.`;
    }
  }
  return null;
}

export function validateAndCanonicalizeTxtValue(raw: string): {
  value?: string;
  error?: string;
} {
  const stripped = raw.trim();
  if (!stripped) {
    return { error: "TXT record value must not be empty." };
  }

  if (stripped.startsWith('"')) {
    const chunks: string[] = [];
    let idx = 0;
    const len = stripped.length;

    while (idx < len) {
      while (idx < len && /\s/.test(stripped[idx] ?? "")) {
        idx += 1;
      }
      if (idx >= len) {
        break;
      }
      if (stripped[idx] !== '"') {
        return {
          error:
            "Quoted TXT record chunks must each be enclosed in double quotes.",
        };
      }
      idx += 1;
      let buf = "";
      let closed = false;

      while (idx < len) {
        const ch = stripped[idx] ?? "";
        if (ch === '"') {
          closed = true;
          idx += 1;
          break;
        }
        if (ch === "\\") {
          idx += 1;
          if (idx >= len) {
            return {
              error: "Unterminated escape sequence in TXT record value.",
            };
          }
          const esc = stripped[idx] ?? "";
          if (esc === '"' || esc === "\\") {
            buf += esc;
            idx += 1;
          } else if (/^\d{3}/.test(stripped.slice(idx, idx + 3))) {
            const octet = Number.parseInt(stripped.slice(idx, idx + 3), 10);
            if (octet < 0x20 || octet > 0x7e) {
              return {
                error:
                  "TXT decimal escape sequences must decode to printable ASCII (032-126).",
              };
            }
            buf += String.fromCharCode(octet);
            idx += 3;
          } else {
            return {
              error: `Unsupported escape sequence '\\${esc}' in TXT record value.`,
            };
          }
        } else {
          buf += ch;
          idx += 1;
        }
      }

      if (!closed) {
        return { error: "Unclosed double quote in TXT record value." };
      }
      if (idx < len && !/\s/.test(stripped[idx] ?? "")) {
        return {
          error: "Adjacent TXT chunks must be separated by whitespace.",
        };
      }

      const asciiErr = ensurePrintableAscii(buf, "TXT record chunk");
      if (asciiErr) {
        return { error: asciiErr };
      }
      if (buf.length === 0) {
        return { error: "TXT record chunk must not be empty." };
      }
      if (buf.length > MAX_TXT_CHUNK_BYTES) {
        return {
          error: `Each TXT character-string chunk must not exceed ${MAX_TXT_CHUNK_BYTES} bytes.`,
        };
      }
      chunks.push(buf);
    }

    if (chunks.length === 0) {
      return { error: "TXT record value must not be empty." };
    }
    const totalBytes = chunks.reduce((sum, c) => sum + c.length, 0);
    if (totalBytes > MAX_TXT_TOTAL_BYTES) {
      return {
        error: `TXT record value must not exceed ${MAX_TXT_TOTAL_BYTES} total bytes.`,
      };
    }

    return { value: chunks.map(encodeTxtChunk).join(" ") };
  }

  const asciiErr = ensurePrintableAscii(stripped, "TXT record value");
  if (asciiErr) {
    return { error: asciiErr };
  }
  if (stripped.length > MAX_TXT_CHUNK_BYTES) {
    return {
      error: `Unquoted TXT value exceeds ${MAX_TXT_CHUNK_BYTES} bytes; split longer TXT values into space-separated quoted chunks ("chunk1" "chunk2").`,
    };
  }
  return { value: encodeTxtChunk(stripped) };
}

function validateCaaIssuerValue(inner: string): {
  value?: string;
  error?: string;
} {
  const cleaned = inner.trim();
  if (!cleaned) {
    return {
      error:
        "CAA issue/issuewild value must not be empty (use ';' to disallow all).",
    };
  }
  if (cleaned === ";") {
    return { value: ";" };
  }

  const rawSegments = cleaned.split(";");
  if (rawSegments.some((seg) => !seg.trim())) {
    return {
      error:
        "CAA issue/issuewild value contains an empty semicolon-separated segment.",
    };
  }

  const domainPart = (rawSegments[0] ?? "").trim();
  if (!isValidTargetFqdn(domainPart, false)) {
    return { error: `Invalid CA domain in CAA record: '${domainPart}'.` };
  }
  const normalizedDomain = domainPart.replace(/\.$/, "").toLowerCase();

  const paramParts = rawSegments.slice(1).map((seg) => seg.trim());
  for (const param of paramParts) {
    if (!CAA_PARAM_RE.test(param)) {
      return { error: `Invalid CAA parameter syntax: '${param}'.` };
    }
  }

  return {
    value:
      paramParts.length > 0
        ? `${normalizedDomain}; ${paramParts.join("; ")}`
        : normalizedDomain,
  };
}

function validateHttpUriAuthority(netloc: string): {
  authority?: string;
  error?: string;
} {
  if (!netloc || netloc.includes("@") || netloc.endsWith(":")) {
    return {
      error: "CAA iodef HTTP(S) URI must contain a valid host authority.",
    };
  }

  let port: number | undefined;
  let canonicalHost: string;

  if (netloc.startsWith("[")) {
    const closeIdx = netloc.indexOf("]");
    if (closeIdx === -1) {
      return { error: "Unclosed IPv6 bracket in CAA iodef URI authority." };
    }
    const ipv6Body = netloc.slice(1, closeIdx);
    const canonicalIpv6 = canonicalizeIpv6(ipv6Body);
    if (!canonicalIpv6) {
      return { error: "Invalid IPv6 host in CAA iodef URI authority." };
    }
    const rest = netloc.slice(closeIdx + 1);
    if (rest) {
      if (!rest.startsWith(":")) {
        return {
          error: "Malformed port separator after IPv6 host in CAA iodef URI.",
        };
      }
      const portCheck = parseUintInRange(rest.slice(1), "URI port", 1, 65535);
      if (portCheck.error || portCheck.value === undefined) {
        return { error: portCheck.error };
      }
      port = portCheck.value;
    }
    canonicalHost = `[${canonicalIpv6}]`;
  } else {
    if (netloc.includes("[") || netloc.includes("]")) {
      return { error: "Malformed brackets in CAA iodef URI authority." };
    }
    const colonCount = (netloc.match(/:/g) ?? []).length;
    if (colonCount > 1) {
      return {
        error: "IPv6 host in CAA iodef URI must be enclosed in brackets.",
      };
    }

    let rawHost = netloc;
    if (colonCount === 1) {
      const idx = netloc.indexOf(":");
      rawHost = netloc.slice(0, idx);
      const portCheck = parseUintInRange(
        netloc.slice(idx + 1),
        "URI port",
        1,
        65535
      );
      if (portCheck.error || portCheck.value === undefined) {
        return { error: portCheck.error };
      }
      port = portCheck.value;
    }

    if (!rawHost) {
      return { error: "CAA iodef HTTP(S) URI must include a valid host." };
    }

    const strippedHost = rawHost.endsWith(".") ? rawHost.slice(0, -1) : rawHost;
    const hostLabels = strippedHost.split(".").filter(Boolean);
    if (hostLabels.length > 0 && hostLabels.every((lbl) => /^\d+$/.test(lbl))) {
      if (!isStrictIpv4(rawHost)) {
        return {
          error: `Malformed IPv4 URI authority in CAA iodef record: '${rawHost}'.`,
        };
      }
      canonicalHost = rawHost;
    } else if (isValidTargetFqdn(rawHost, false, 1)) {
      canonicalHost = rawHost.replace(/\.$/, "").toLowerCase();
    } else {
      return {
        error: `CAA iodef HTTP(S) URI contains an invalid hostname: '${rawHost}'.`,
      };
    }
  }

  return {
    authority: port !== undefined ? `${canonicalHost}:${port}` : canonicalHost,
  };
}

function rejectControlCharsInMailtoComponent(
  rawComponent: string,
  label: string
): string | null {
  if (rawComponent.length > MAX_MAILTO_COMPONENT_LENGTH) {
    return `CAA iodef mailto: ${label} exceeds maximum length of ${MAX_MAILTO_COMPONENT_LENGTH} characters.`;
  }

  let current = rawComponent;
  for (let pass = 0; pass <= MAX_MAILTO_DECODE_PASSES; pass += 1) {
    for (let i = 0; i < current.length; i += 1) {
      const code = current.charCodeAt(i);
      if (code < 0x20 || code === 0x7f) {
        return `CAA iodef mailto: ${label} must not contain CR, LF, or control characters.`;
      }
    }
    let nextDecoded: string;
    try {
      nextDecoded = decodeURIComponent(current);
    } catch {
      return "CAA iodef URI contains an invalid percent-escape sequence.";
    }
    if (nextDecoded === current) {
      return null;
    }
    current = nextDecoded;
  }

  return `CAA iodef mailto: ${label} exceeds maximum percent-encoding depth of ${MAX_MAILTO_DECODE_PASSES}.`;
}

function validateCaaIodefValue(inner: string): {
  value?: string;
  error?: string;
} {
  const cleaned = inner.trim();
  if (
    !cleaned ||
    /\s/.test(cleaned) ||
    FORBIDDEN_URI_CHARS_RE.test(cleaned)
  ) {
    return {
      error:
        "CAA iodef value must be a valid mailto:, http://, or https:// URI.",
    };
  }
  if (INVALID_PERCENT_ESCAPE_RE.test(cleaned)) {
    return {
      error: "CAA iodef URI contains an invalid percent-escape sequence.",
    };
  }

  const lower = cleaned.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    const scheme = lower.startsWith("https://") ? "https" : "http";
    const rest = cleaned.slice(scheme.length + 3);
    const hashIdx = rest.indexOf("#");
    const withoutFrag = hashIdx === -1 ? rest : rest.slice(0, hashIdx);
    const fragment = hashIdx === -1 ? "" : rest.slice(hashIdx + 1);
    const qIdx = withoutFrag.indexOf("?");
    const withoutQuery = qIdx === -1 ? withoutFrag : withoutFrag.slice(0, qIdx);
    const query = qIdx === -1 ? "" : withoutFrag.slice(qIdx + 1);
    const slashIdx = withoutQuery.indexOf("/");
    const netloc = slashIdx === -1 ? withoutQuery : withoutQuery.slice(0, slashIdx);
    const path = slashIdx === -1 ? "" : withoutQuery.slice(slashIdx);

    const authCheck = validateHttpUriAuthority(netloc);
    if (authCheck.error || !authCheck.authority) {
      return { error: authCheck.error };
    }
    let rebuilt = `${scheme}://${authCheck.authority}${path}`;
    if (query) {
      rebuilt += `?${query}`;
    }
    if (fragment) {
      rebuilt += `#${fragment}`;
    }
    return { value: rebuilt };
  }

  if (lower.startsWith("mailto:")) {
    const rest = cleaned.slice("mailto:".length);
    if (rest.startsWith("//") || rest.includes("#")) {
      return {
        error:
          "CAA iodef mailto: URI must not include an authority or fragment.",
      };
    }
    const qIdx = rest.indexOf("?");
    const recipient = (qIdx === -1 ? rest : rest.slice(0, qIdx)).trim();
    const query = qIdx === -1 ? "" : rest.slice(qIdx + 1);

    const atParts = recipient.split("@");
    if (atParts.length !== 2) {
      return {
        error:
          "CAA iodef mailto: URI must include a single valid email address.",
      };
    }
    const [localPart, domainPart] = atParts;
    if (!localPart || !domainPart || domainPart.includes("%")) {
      return {
        error: "CAA iodef mailto: URI must include a valid email address.",
      };
    }

    let decodedLocal: string;
    try {
      decodedLocal = decodeURIComponent(localPart);
    } catch {
      return {
        error: "CAA iodef URI contains an invalid percent-escape sequence.",
      };
    }
    if (!decodedLocal || new TextEncoder().encode(decodedLocal).length > 64) {
      return {
        error: "CAA iodef mailto: local-part must be 1 to 64 bytes.",
      };
    }
    const atoms = decodedLocal.split(".");
    if (atoms.some((atom) => !atom || !EMAIL_ATEXT_ATOM_RE.test(atom))) {
      return {
        error: "CAA iodef mailto: local-part contains invalid email syntax.",
      };
    }
    if (!isValidTargetFqdn(domainPart, false)) {
      return {
        error: `CAA iodef mailto: contains an invalid domain: '${domainPart}'.`,
      };
    }
    const normalizedDomain = domainPart.replace(/\.$/, "").toLowerCase();

    if (query) {
      for (const param of query.split("&")) {
        const eqIdx = param.indexOf("=");
        if (eqIdx === -1) {
          return {
            error:
              "CAA iodef mailto: query parameters must use key=value syntax.",
          };
        }
        const hname = param.slice(0, eqIdx);
        const hval = param.slice(eqIdx + 1);
        const nameErr = rejectControlCharsInMailtoComponent(
          hname,
          "header name"
        );
        if (nameErr) {
          return { error: nameErr };
        }
        if (!MAILTO_HNAME_RE.test(hname)) {
          return {
            error: `Invalid mailto: header parameter name: '${hname}'.`,
          };
        }
        const valErr = rejectControlCharsInMailtoComponent(
          hval,
          "header value"
        );
        if (valErr) {
          return { error: valErr };
        }
      }
      return { value: `mailto:${localPart}@${normalizedDomain}?${query}` };
    }

    return { value: `mailto:${localPart}@${normalizedDomain}` };
  }

  return {
    error: "CAA iodef value must use scheme 'mailto', 'http', or 'https'.",
  };
}

export function createEmptyValueRow(recordType: DnsRecordType): RecordValueRow {
  switch (recordType) {
    case "MX":
      return { kind: "mx", priority: "10", target: "" };
    case "SRV":
      return { kind: "srv", priority: "10", weight: "60", port: "443", target: "" };
    case "CAA":
      return { kind: "caa", flags: "0", tag: "issue", value: "" };
    default:
      return { kind: "simple", value: "" };
  }
}

export function parseMxValue(raw: string): MxValueRow {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 2) {
    return { kind: "mx", priority: parts[0] ?? "10", target: parts[1] ?? "" };
  }
  return { kind: "mx", priority: "10", target: raw.trim() };
}

export function serializeMxValue(row: MxValueRow): {
  value?: string;
  error?: string;
} {
  const priorityCheck = parseUintInRange(row.priority, "MX priority", 0, 65535);
  if (priorityCheck.error || priorityCheck.value === undefined) {
    return { error: priorityCheck.error };
  }
  const rawTarget = row.target.trim();
  if (!isValidTargetFqdn(rawTarget, false)) {
    return { error: "Enter a valid mail server FQDN (e.g., mail.example.com)." };
  }
  const target = rawTarget.replace(/\.$/, "").toLowerCase();
  return { value: `${priorityCheck.value} ${target}` };
}

export function parseSrvValue(raw: string): SrvValueRow {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 4) {
    return {
      kind: "srv",
      priority: parts[0] ?? "10",
      weight: parts[1] ?? "60",
      port: parts[2] ?? "443",
      target: parts[3] ?? "",
    };
  }
  return {
    kind: "srv",
    priority: "10",
    weight: "60",
    port: "443",
    target: raw.trim(),
  };
}

export function serializeSrvValue(row: SrvValueRow): {
  value?: string;
  error?: string;
} {
  const prio = parseUintInRange(row.priority, "SRV priority", 0, 65535);
  if (prio.error || prio.value === undefined) {
    return { error: prio.error };
  }
  const weight = parseUintInRange(row.weight, "SRV weight", 0, 65535);
  if (weight.error || weight.value === undefined) {
    return { error: weight.error };
  }
  const port = parseUintInRange(row.port, "SRV port", 0, 65535);
  if (port.error || port.value === undefined) {
    return { error: port.error };
  }

  const rawTarget = row.target.trim();
  if (rawTarget === ".") {
    return { value: `${prio.value} ${weight.value} ${port.value} .` };
  }
  if (!isValidTargetFqdn(rawTarget, false)) {
    return {
      error:
        "Enter a valid target FQDN (e.g., sip.example.com) or '.' for unavailable.",
    };
  }
  const target = rawTarget.replace(/\.$/, "").toLowerCase();
  return { value: `${prio.value} ${weight.value} ${port.value} ${target}` };
}

export function parseCaaValue(raw: string): CaaValueRow {
  const match = CAA_VALUE_RE.exec(raw);
  if (match) {
    const [, flagsToken, tagToken, inner] = match;
    const normalizedTag = (tagToken ?? "issue").toLowerCase();
    const tag: CaaTag = (SUPPORTED_CAA_TAGS as readonly string[]).includes(
      normalizedTag
    )
      ? (normalizedTag as CaaTag)
      : "issue";
    const unescaped = (inner ?? "").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    return {
      kind: "caa",
      flags: flagsToken ?? "0",
      tag,
      value: unescaped,
    };
  }
  return { kind: "caa", flags: "0", tag: "issue", value: raw.trim() };
}

export function serializeCaaValue(row: CaaValueRow): {
  value?: string;
  error?: string;
} {
  const flagsCheck = parseUintInRange(row.flags, "CAA flags", 0, 255);
  if (flagsCheck.error || flagsCheck.value === undefined) {
    return { error: flagsCheck.error };
  }
  if (!(SUPPORTED_CAA_TAGS as readonly string[]).includes(row.tag)) {
    return { error: "CAA tag must be issue, issuewild, or iodef." };
  }

  const asciiErr = ensurePrintableAscii(row.value, "CAA value");
  if (asciiErr) {
    return { error: asciiErr };
  }

  const innerCheck =
    row.tag === "iodef"
      ? validateCaaIodefValue(row.value)
      : validateCaaIssuerValue(row.value);

  if (innerCheck.error || innerCheck.value === undefined) {
    return { error: innerCheck.error };
  }

  const escaped = innerCheck.value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return { value: `${flagsCheck.value} ${row.tag} "${escaped}"` };
}

export function parseRecordValuesToRows(
  recordType: DnsRecordType,
  values: readonly string[]
): RecordValueRow[] {
  if (values.length === 0) {
    return [createEmptyValueRow(recordType)];
  }
  return values.map((val) => {
    switch (recordType) {
      case "MX":
        return parseMxValue(val);
      case "SRV":
        return parseSrvValue(val);
      case "CAA":
        return parseCaaValue(val);
      default:
        return { kind: "simple", value: val };
    }
  });
}

export function serializeAndValidateRecordRows(
  recordType: DnsRecordType,
  rows: readonly RecordValueRow[]
): { values?: string[]; rowErrors?: Record<number, string>; error?: string } {
  if (rows.length === 0) {
    return { error: "At least one record value is required." };
  }
  if (rows.length > MAX_RECORD_VALUES) {
    return { error: `A record set cannot exceed ${MAX_RECORD_VALUES} values.` };
  }
  if (recordType === "CNAME" && rows.length !== 1) {
    return {
      error: "CNAME records must contain exactly one target domain value.",
    };
  }

  const serialized: string[] = [];
  const rowErrors: Record<number, string> = {};
  const seen = new Set<string>();

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) {
      continue;
    }

    let val: string | undefined;
    let err: string | undefined;

    if (recordType === "MX" && row.kind === "mx") {
      ({ value: val, error: err } = serializeMxValue(row));
    } else if (recordType === "SRV" && row.kind === "srv") {
      ({ value: val, error: err } = serializeSrvValue(row));
    } else if (recordType === "CAA" && row.kind === "caa") {
      ({ value: val, error: err } = serializeCaaValue(row));
    } else if (row.kind === "simple") {
      const trimmed = row.value.trim();
      if (!trimmed) {
        err = "Record value is required.";
      } else {
        switch (recordType) {
          case "A":
            if (!isStrictIpv4(trimmed)) {
              err = "Enter a valid IPv4 address (e.g., 203.0.113.10).";
            } else {
              val = trimmed;
            }
            break;
          case "AAAA": {
            const canonical = canonicalizeIpv6(trimmed);
            if (!canonical) {
              err = "Enter a valid IPv6 address (e.g., 2001:db8::1).";
            } else {
              val = canonical;
            }
            break;
          }
          case "CNAME":
            if (!isValidTargetFqdn(trimmed, true)) {
              err = "Enter a valid target domain name (e.g., target.example.net).";
            } else {
              val = trimmed.replace(/\.$/, "").toLowerCase();
            }
            break;
          case "NS":
          case "PTR":
            if (!isValidTargetFqdn(trimmed, false)) {
              err = `Enter a valid target domain name for ${recordType} record.`;
            } else {
              val = trimmed.replace(/\.$/, "").toLowerCase();
            }
            break;
          case "TXT":
            ({ value: val, error: err } = validateAndCanonicalizeTxtValue(trimmed));
            break;
          default:
            val = trimmed;
        }
      }
    } else {
      err = "Invalid value row for selected record type.";
    }

    if (err) {
      rowErrors[i] = err;
      continue;
    }

    if (val !== undefined) {
      if (seen.has(val)) {
        rowErrors[i] = "Duplicate value in this record set.";
        continue;
      }
      seen.add(val);
      serialized.push(val);
    }
  }

  if (Object.keys(rowErrors).length > 0) {
    return { rowErrors };
  }

  return { values: serialized };
}
