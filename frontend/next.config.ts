import type { NextConfig } from "next";

function resolveBackendApiOrigin(
  rawOrigin: string | undefined = process.env.BACKEND_API_ORIGIN,
  appEnv: string | undefined = process.env.APP_ENV
): string | null {
  const trimmed = rawOrigin?.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("BACKEND_API_ORIGIN must be a valid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("BACKEND_API_ORIGIN must use http:// or https://.");
  }

  const isProduction = appEnv?.trim().toLowerCase() === "production";
  if (isProduction && parsed.protocol !== "https:") {
    throw new Error("BACKEND_API_ORIGIN must use https:// when APP_ENV=production.");
  }

  return trimmed.replace(/\/+$/, "");
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@cloudscape-design/components",
    "@cloudscape-design/component-styles",
  ],
  async rewrites() {
    const backendOrigin = resolveBackendApiOrigin();
    if (!backendOrigin) {
      return [];
    }
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
