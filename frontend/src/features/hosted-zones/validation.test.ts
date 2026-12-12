import { describe, expect, it } from "vitest";
import {
  isIpv4Literal,
  MAX_COMMENT_LENGTH,
  validateHostedZoneComment,
  validateHostedZoneName,
  validateHostedZoneType,
} from "./validation";

describe("Hosted Zone validation helpers", () => {
  it("normalizes valid domain names including uppercase, trailing dot, and private numeric TLD", () => {
    expect(validateHostedZoneName("Example.COM.")).toEqual({
      normalized: "example.com",
    });
    expect(validateHostedZoneName("  corp.123  ")).toEqual({
      normalized: "corp.123",
    });
    expect(validateHostedZoneName("sub-domain.example.co.uk")).toEqual({
      normalized: "sub-domain.example.co.uk",
    });
  });

  it("rejects empty, malformed, single-label, and IPv4 literal domain names", () => {
    expect(validateHostedZoneName("").error).toBeTruthy();
    expect(validateHostedZoneName("localhost").error).toBeTruthy();
    expect(validateHostedZoneName("example.com..").error).toBeTruthy();
    expect(validateHostedZoneName("bad domain.com").error).toBeTruthy();
    expect(validateHostedZoneName("-bad.example.com").error).toBeTruthy();
    expect(validateHostedZoneName("192.0.2.1").error).toContain("IPv4");
    expect(validateHostedZoneName("10.0.0.1.").error).toContain("IPv4");
    expect(isIpv4Literal("192.0.2.1")).toBe(true);
    expect(isIpv4Literal("corp.123")).toBe(false);
  });

  it("validates comment length and zone_type values", () => {
    expect(validateHostedZoneComment("Valid comment")).toBeUndefined();
    expect(validateHostedZoneComment("a".repeat(MAX_COMMENT_LENGTH + 1))).toBeTruthy();
    expect(validateHostedZoneType("public")).toBe(true);
    expect(validateHostedZoneType("private")).toBe(true);
    expect(validateHostedZoneType("internal")).toBe(false);
  });
});
