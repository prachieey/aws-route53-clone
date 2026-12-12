const MAX_DECODE_PASSES = 3;

function hasUnsafeRedirectPattern(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) {
    return true;
  }

  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return true;
  }

  const pathOnly = value.split(/[?#]/, 1)[0] ?? "";
  if (
    pathOnly.startsWith("//") ||
    pathOnly === "/login" ||
    pathOnly.startsWith("/login/")
  ) {
    return true;
  }

  return false;
}

/**
 * Validates a `next` query parameter to prevent open-redirect vulnerabilities.
 * Only permits same-origin relative paths and avoids redirecting back to /login.
 * Rejects malformed percent-encoding, over-depth nested percent-encoding,
 * encoded protocol-relative URLs, encoded backslashes, control characters,
 * and external URLs.
 */
export function getSafeRedirectPath(raw: string | null | undefined): string {
  if (!raw) {
    return "/";
  }

  const trimmed = raw.trim();
  if (hasUnsafeRedirectPattern(trimmed)) {
    return "/";
  }

  let current = trimmed;
  let stabilized = false;

  for (let pass = 0; pass < MAX_DECODE_PASSES; pass += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return "/";
    }

    if (hasUnsafeRedirectPattern(decoded)) {
      return "/";
    }

    if (decoded === current) {
      stabilized = true;
      break;
    }

    current = decoded;
  }

  if (!stabilized) {
    let nextPass: string;
    try {
      nextPass = decodeURIComponent(current);
    } catch {
      return "/";
    }

    if (nextPass !== current) {
      return "/";
    }
  }

  return trimmed;
}
