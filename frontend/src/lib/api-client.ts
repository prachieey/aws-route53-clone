import { env } from "@/lib/env";

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = "ApiError";
    this.status = status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  database: string;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const response = await fetch(`${env.apiBaseUrl}${normalizedPath}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let payload: ApiErrorPayload = {
      code: "HTTP_ERROR",
      message: `Request failed with status ${response.status}`,
    };
    try {
      const parsed = (await response.json()) as Partial<ApiErrorPayload>;
      if (parsed.code && parsed.message) {
        payload = {
          code: parsed.code,
          message: parsed.message,
          details: parsed.details,
        };
      }
    } catch {
      // Fallback to default HTTP error payload when body is not JSON.
    }
    throw new ApiError(response.status, payload);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function getHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health", { method: "GET" });
}
