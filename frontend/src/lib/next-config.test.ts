import { afterEach, describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("nextConfig same-origin /api/v1 rewrite proxy", () => {
  const originalBackendOrigin = process.env.BACKEND_API_ORIGIN;
  const originalAppEnv = process.env.APP_ENV;

  afterEach(() => {
    if (originalBackendOrigin === undefined) {
      delete process.env.BACKEND_API_ORIGIN;
    } else {
      process.env.BACKEND_API_ORIGIN = originalBackendOrigin;
    }
    if (originalAppEnv === undefined) {
      delete process.env.APP_ENV;
    } else {
      process.env.APP_ENV = originalAppEnv;
    }
  });

  it("returns no rewrites when BACKEND_API_ORIGIN is unset", async () => {
    delete process.env.BACKEND_API_ORIGIN;
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toEqual([]);
  });

  it("proxies /api/v1/:path* to BACKEND_API_ORIGIN without trailing slash duplication", async () => {
    process.env.BACKEND_API_ORIGIN = "https://route53-backend.onrender.com///";
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toEqual([
      {
        source: "/api/v1/:path*",
        destination: "https://route53-backend.onrender.com/api/v1/:path*",
      },
    ]);
  });

  it("allows http:// BACKEND_API_ORIGIN in non-production environments", async () => {
    process.env.APP_ENV = "development";
    process.env.BACKEND_API_ORIGIN = "http://localhost:8000";
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toEqual([
      {
        source: "/api/v1/:path*",
        destination: "http://localhost:8000/api/v1/:path*",
      },
    ]);
  });

  it("accepts valid https:// BACKEND_API_ORIGIN when APP_ENV=production", async () => {
    process.env.APP_ENV = "production";
    process.env.BACKEND_API_ORIGIN = "https://route53-backend.onrender.com";
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toEqual([
      {
        source: "/api/v1/:path*",
        destination: "https://route53-backend.onrender.com/api/v1/:path*",
      },
    ]);
  });

  it("rejects http:// BACKEND_API_ORIGIN when APP_ENV=production", async () => {
    process.env.APP_ENV = "production";
    process.env.BACKEND_API_ORIGIN = "http://route53-backend.onrender.com";
    await expect(nextConfig.rewrites?.()).rejects.toThrow(
      "BACKEND_API_ORIGIN must use https:// when APP_ENV=production."
    );
  });

  it("rejects non-HTTP(S) schemes and malformed URLs", async () => {
    process.env.APP_ENV = "production";
    process.env.BACKEND_API_ORIGIN = "ftp://route53-backend.onrender.com";
    await expect(nextConfig.rewrites?.()).rejects.toThrow(
      "BACKEND_API_ORIGIN must use http:// or https://."
    );

    process.env.BACKEND_API_ORIGIN = "not-a-valid-url";
    await expect(nextConfig.rewrites?.()).rejects.toThrow(
      "BACKEND_API_ORIGIN must be a valid URL."
    );
  });
});
