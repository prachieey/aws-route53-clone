import { describe, expect, it } from "vitest";
import {
  canonicalizeIpv6,
  isValidIpv6Literal,
  MAX_TTL,
  MAX_TXT_CHUNK_BYTES,
  MAX_TXT_TOTAL_BYTES,
  parseCaaValue,
  parseMxValue,
  parseSrvValue,
  resolveRecordNameInput,
  serializeAndValidateRecordRows,
  serializeCaaValue,
  serializeMxValue,
  serializeSrvValue,
  toRelativeRecordName,
  validateAndCanonicalizeTxtValue,
  validateTtlInput,
} from "./validation";

describe("Issue 1 — Record name resolution and out-of-zone FQDN rejection", () => {
  it("resolves @, single relative labels, underscore service prefixes, and in-zone FQDNs", () => {
    expect(resolveRecordNameInput("@", "example.com")).toEqual({
      fqdn: "example.com",
      isApex: true,
    });
    expect(resolveRecordNameInput("", "example.com")).toEqual({
      fqdn: "example.com",
      isApex: true,
    });
    expect(resolveRecordNameInput("api", "example.com")).toEqual({
      fqdn: "api.example.com",
      isApex: false,
    });
    expect(resolveRecordNameInput("*", "example.com")).toEqual({
      fqdn: "*.example.com",
      isApex: false,
    });
    expect(resolveRecordNameInput("_sip._tcp", "example.com")).toEqual({
      fqdn: "_sip._tcp.example.com",
      isApex: false,
    });
    expect(resolveRecordNameInput("api.example.com", "example.com")).toEqual({
      fqdn: "api.example.com",
      isApex: false,
    });
    expect(resolveRecordNameInput("API.Example.COM.", "example.com")).toEqual({
      fqdn: "api.example.com",
      isApex: false,
    });
    expect(resolveRecordNameInput("*.cdn.example.com", "example.com")).toEqual({
      fqdn: "*.cdn.example.com",
      isApex: false,
    });

    expect(toRelativeRecordName("example.com", "example.com")).toBe("@");
    expect(toRelativeRecordName("api.example.com", "example.com")).toBe("api");
  });

  it("rejects out-of-zone FQDNs with or without trailing dot and malformed multi-label inputs", () => {
    expect(resolveRecordNameInput("api.other.com", "example.com").error).toContain(
      'must belong to hosted zone "example.com"'
    );
    expect(resolveRecordNameInput("api.other.com.", "example.com").error).toContain(
      'must belong to hosted zone "example.com"'
    );
    expect(resolveRecordNameInput("bad..example.com", "example.com").error).toBeTruthy();
    expect(resolveRecordNameInput("api.example.com..", "example.com").error).toBeTruthy();
    expect(resolveRecordNameInput("-bad.example.com", "example.com").error).toBeTruthy();
    expect(resolveRecordNameInput("api.*.example.com", "example.com").error).toBeTruthy();
  });
});

describe("Issue 2 — Strict IPv6 validation and embedded IPv4 placement", () => {
  it("accepts valid compressed, full, and terminal IPv4-mapped IPv6 addresses", () => {
    expect(canonicalizeIpv6("2001:db8::1")).toBe("2001:db8::1");
    expect(canonicalizeIpv6("2001:0db8:0:0:0:0:0:1")).toBe("2001:db8::1");
    expect(canonicalizeIpv6("::1")).toBe("::1");
    expect(canonicalizeIpv6("::")).toBe("::");
    expect(canonicalizeIpv6("::ffff:192.0.2.1")).toBe("::ffff:c000:201");
    expect(isValidIpv6Literal("2001:db8:0:0:0:0:192.0.2.1")).toBe(true);
  });

  it("rejects non-terminal embedded IPv4, trailing dots, and malformed IPv6 addresses", () => {
    expect(isValidIpv6Literal("192.0.2.1::")).toBe(false);
    expect(isValidIpv6Literal("::192.0.2.1:1")).toBe(false);
    expect(isValidIpv6Literal("2001:db8::1.")).toBe(false);
    expect(isValidIpv6Literal("::ffff:192.0.2.1.")).toBe(false);
    expect(isValidIpv6Literal("2001:db8::1%eth0")).toBe(false);
    expect(isValidIpv6Literal("192.0.2.1")).toBe(false);
  });
});

describe("Issue 3 — Strict SRV and MX target dot validation", () => {
  it("accepts exact '.' for SRV and valid single trailing-dot FQDNs, while rejecting '..'", () => {
    expect(
      serializeSrvValue({
        kind: "srv",
        priority: "0",
        weight: "0",
        port: "0",
        target: ".",
      })
    ).toEqual({ value: "0 0 0 ." });

    expect(
      serializeSrvValue({
        kind: "srv",
        priority: "0",
        weight: "0",
        port: "0",
        target: "..",
      }).error
    ).toBeTruthy();

    expect(
      serializeSrvValue({
        kind: "srv",
        priority: "10",
        weight: "60",
        port: "5060",
        target: "Sip.Example.COM.",
      })
    ).toEqual({ value: "10 60 5060 sip.example.com" });

    expect(
      serializeSrvValue({
        kind: "srv",
        priority: "10",
        weight: "60",
        port: "5060",
        target: "sip.example.com..",
      }).error
    ).toBeTruthy();

    expect(
      serializeMxValue({
        kind: "mx",
        priority: "10",
        target: "Mail.Example.COM.",
      })
    ).toEqual({ value: "10 mail.example.com" });

    expect(
      serializeMxValue({
        kind: "mx",
        priority: "10",
        target: "mail.example.com..",
      }).error
    ).toBeTruthy();

    expect(
      serializeMxValue({
        kind: "mx",
        priority: "10",
        target: "..",
      }).error
    ).toBeTruthy();

    expect(parseMxValue("10 mail.example.com")).toEqual({
      kind: "mx",
      priority: "10",
      target: "mail.example.com",
    });
    expect(parseSrvValue("10 60 5060 sip.example.com")).toEqual({
      kind: "srv",
      priority: "10",
      weight: "60",
      port: "5060",
      target: "sip.example.com",
    });
  });
});

describe("Issue 4 — Backend-aligned TXT and CAA validation", () => {
  it("validates TXT quoting, chunk 255-byte limit, total 4096-byte limit, and escapes", () => {
    expect(validateAndCanonicalizeTxtValue("v=spf1 ~all")).toEqual({
      value: '"v=spf1 ~all"',
    });
    expect(validateAndCanonicalizeTxtValue('"chunk1" "chunk2"')).toEqual({
      value: '"chunk1" "chunk2"',
    });
    expect(
      validateAndCanonicalizeTxtValue("a".repeat(MAX_TXT_CHUNK_BYTES)).value
    ).toBe(`"${"a".repeat(MAX_TXT_CHUNK_BYTES)}"`);

    // Unquoted > 255 bytes rejected
    expect(
      validateAndCanonicalizeTxtValue("a".repeat(MAX_TXT_CHUNK_BYTES + 1)).error
    ).toContain("255 bytes");

    // Quoted chunk > 255 bytes rejected
    expect(
      validateAndCanonicalizeTxtValue(`"${"a".repeat(MAX_TXT_CHUNK_BYTES + 1)}"`)
        .error
    ).toContain("255 bytes");

    // Total > 4096 bytes rejected
    const oversizedChunks = new Array(17)
      .fill(`"${"a".repeat(250)}"`)
      .join(" ");
    expect(oversizedChunks.length).toBeGreaterThan(MAX_TXT_TOTAL_BYTES);
    expect(validateAndCanonicalizeTxtValue(oversizedChunks).error).toContain(
      "4096"
    );

    // Malformed quotes / adjacent chunks / empty chunks rejected
    expect(validateAndCanonicalizeTxtValue('"unclosed').error).toBeTruthy();
    expect(validateAndCanonicalizeTxtValue('"a""b"').error).toBeTruthy();
    expect(validateAndCanonicalizeTxtValue('""').error).toBeTruthy();
    expect(validateAndCanonicalizeTxtValue('"a" trailing').error).toBeTruthy();
  });

  it("validates CAA flags, issue/issuewild parameters, and iodef URI rules", () => {
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "issue",
        value: "letsencrypt.org",
      })
    ).toEqual({ value: '0 issue "letsencrypt.org"' });

    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "issue",
        value: ";",
      })
    ).toEqual({ value: '0 issue ";"' });

    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "issue",
        value: ";;",
      }).error
    ).toBeTruthy();

    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "mailto:security@example.com",
      })
    ).toEqual({ value: '0 iodef "mailto:security@example.com"' });

    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "https://127.0.0.1/report",
      })
    ).toEqual({ value: '0 iodef "https://127.0.0.1/report"' });

    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "https://localhost/report",
      })
    ).toEqual({ value: '0 iodef "https://localhost/report"' });

    // Invalid iodef URIs rejected
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "not-a-uri",
      }).error
    ).toBeTruthy();
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "http://:80/path",
      }).error
    ).toBeTruthy();
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "mailto:a..b@example.com",
      }).error
    ).toBeTruthy();
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "0",
        tag: "iodef",
        value: "mailto:a@example.com?subject=%0D%0ABcc%3Aevil%40example.net",
      }).error
    ).toBeTruthy();
    expect(
      serializeCaaValue({
        kind: "caa",
        flags: "300",
        tag: "issue",
        value: "letsencrypt.org",
      }).error
    ).toBeTruthy();

    expect(parseCaaValue('0 iodef "mailto:sec@example.com"')).toEqual({
      kind: "caa",
      flags: "0",
      tag: "iodef",
      value: "mailto:sec@example.com",
    });
  });
});

describe("Issue 5 — Canonical duplicate detection and TTL/9-type checks", () => {
  it("detects semantically duplicate IPv6 and TXT representations while allowing distinct values", () => {
    const ipv6Dup = serializeAndValidateRecordRows("AAAA", [
      { kind: "simple", value: "2001:db8::1" },
      { kind: "simple", value: "2001:0db8:0:0:0:0:0:1" },
    ]);
    expect(ipv6Dup.rowErrors?.[1]).toContain("Duplicate");

    const ipv6Distinct = serializeAndValidateRecordRows("AAAA", [
      { kind: "simple", value: "2001:db8::1" },
      { kind: "simple", value: "2001:db8::2" },
    ]);
    expect(ipv6Distinct).toEqual({ values: ["2001:db8::1", "2001:db8::2"] });

    const txtDup = serializeAndValidateRecordRows("TXT", [
      { kind: "simple", value: "v=spf1 ~all" },
      { kind: "simple", value: '"v=spf1 ~all"' },
    ]);
    expect(txtDup.rowErrors?.[1]).toContain("Duplicate");

    const txtDistinct = serializeAndValidateRecordRows("TXT", [
      { kind: "simple", value: "v=spf1 ~all" },
      { kind: "simple", value: "google-site-verification=abc" },
    ]);
    expect(txtDistinct).toEqual({
      values: ['"v=spf1 ~all"', '"google-site-verification=abc"'],
    });
  });

  it("enforces TTL bounds and validates A, CNAME, NS, and PTR records", () => {
    expect(validateTtlInput("0")).toEqual({ value: 0 });
    expect(validateTtlInput(String(MAX_TTL))).toEqual({ value: MAX_TTL });
    expect(validateTtlInput("-1").error).toBeTruthy();
    expect(validateTtlInput(String(MAX_TTL + 1)).error).toBeTruthy();

    expect(
      serializeAndValidateRecordRows("A", [
        { kind: "simple", value: "203.0.113.10" },
      ])
    ).toEqual({ values: ["203.0.113.10"] });
    expect(
      serializeAndValidateRecordRows("CNAME", [
        { kind: "simple", value: "a.example.net" },
        { kind: "simple", value: "b.example.net" },
      ]).error
    ).toContain("exactly one");
    expect(
      serializeAndValidateRecordRows("NS", [
        { kind: "simple", value: "ns1.example.net." },
      ])
    ).toEqual({ values: ["ns1.example.net"] });
    expect(
      serializeAndValidateRecordRows("PTR", [
        { kind: "simple", value: "host.example.com." },
      ])
    ).toEqual({ values: ["host.example.com"] });
  });
});
