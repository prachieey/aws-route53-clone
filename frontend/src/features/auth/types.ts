export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
}

export interface LoginResponse {
  user: AuthUser;
  expires_at: string;
}

export interface LogoutResponse {
  message: string;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";
