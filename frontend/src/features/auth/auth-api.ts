import { apiRequest } from "@/lib/api-client";
import type {
  AuthUser,
  LoginPayload,
  LoginResponse,
  LogoutResponse,
  RegisterPayload,
} from "./types";

export async function registerRequest(
  payload: RegisterPayload
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function loginRequest(
  payload: LoginPayload
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function logoutRequest(): Promise<LogoutResponse> {
  return apiRequest<LogoutResponse>("/auth/logout", {
    method: "POST",
  });
}

export async function getCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/auth/me", {
    method: "GET",
  });
}
