"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "@/lib/api-client";
import {
  clearLegacyTabSessionSlot,
  isMultiSessionEnabled,
  MULTI_SESSION_CHANGE_EVENT,
  MULTI_SESSION_STORAGE_KEY,
} from "@/lib/session-mode";
import {
  getCurrentUser,
  loginRequest,
  logoutRequest,
  registerRequest,
} from "./auth-api";
import type {
  AuthStatus,
  AuthUser,
  LoginPayload,
  RegisterPayload,
} from "./types";

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  sessionExpiredMessage: string | null;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  clearSessionExpiredMessage: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<
    string | null
  >(null);

  const requestSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  const nextRequestSeq = useCallback(() => {
    requestSeqRef.current += 1;
    return requestSeqRef.current;
  }, []);

  const isLatestRequest = useCallback(
    (seq: number) => isMountedRef.current && seq === requestSeqRef.current,
    []
  );

  const refreshSession = useCallback(async () => {
    const seq = nextRequestSeq();
    const usedMultiSession = isMultiSessionEnabled();
    try {
      const currentUser = await getCurrentUser();
      if (!isLatestRequest(seq)) {
        return;
      }
      setUser(currentUser);
      setStatus("authenticated");
      setSessionExpiredMessage(null);
    } catch (error: unknown) {
      if (!isLatestRequest(seq)) {
        return;
      }
      if (
        usedMultiSession &&
        error instanceof ApiError &&
        error.status === 401
      ) {
        clearLegacyTabSessionSlot();
      }
      setUser(null);
      setStatus("unauthenticated");
      if (
        error instanceof ApiError &&
        error.status === 401 &&
        error.code === "SESSION_EXPIRED"
      ) {
        setSessionExpiredMessage(
          "Your session has expired. Please sign in again."
        );
      }
    }
  }, [nextRequestSeq, isLatestRequest]);

  useEffect(() => {
    isMountedRef.current = true;
    void refreshSession();

    const handleMultiSessionChange = () => {
      void refreshSession();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === MULTI_SESSION_STORAGE_KEY) {
        void refreshSession();
      }
    };

    window.addEventListener(
      MULTI_SESSION_CHANGE_EVENT,
      handleMultiSessionChange
    );
    window.addEventListener("storage", handleStorage);

    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
      window.removeEventListener(
        MULTI_SESSION_CHANGE_EVENT,
        handleMultiSessionChange
      );
      window.removeEventListener("storage", handleStorage);
    };
  }, [refreshSession]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<AuthUser> => {
      const seq = nextRequestSeq();
      try {
        const response = await loginRequest(payload);
        if (isLatestRequest(seq)) {
          setUser(response.user);
          setStatus("authenticated");
          setSessionExpiredMessage(null);
        }
        return response.user;
      } catch (error: unknown) {
        if (isLatestRequest(seq)) {
          setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
        }
        throw error;
      }
    },
    [nextRequestSeq, isLatestRequest]
  );

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthUser> => {
      const seq = nextRequestSeq();
      try {
        const response = await registerRequest(payload);
        if (isLatestRequest(seq)) {
          setUser(response.user);
          setStatus("authenticated");
          setSessionExpiredMessage(null);
        }
        return response.user;
      } catch (error: unknown) {
        if (isLatestRequest(seq)) {
          setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
        }
        throw error;
      }
    },
    [nextRequestSeq, isLatestRequest]
  );

  const logout = useCallback(async (): Promise<void> => {
    const seq = nextRequestSeq();
    const usedMultiSession = isMultiSessionEnabled();
    let shouldClearLegacySlot = false;
    try {
      await logoutRequest();
      shouldClearLegacySlot = true;
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        shouldClearLegacySlot = true;
      }
      throw error;
    } finally {
      if (usedMultiSession && shouldClearLegacySlot) {
        clearLegacyTabSessionSlot();
      }
      if (isLatestRequest(seq)) {
        setUser(null);
        setStatus("unauthenticated");
        setSessionExpiredMessage(null);
      }
    }
  }, [nextRequestSeq, isLatestRequest]);

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      sessionExpiredMessage,
      login,
      register,
      logout,
      refreshSession,
      clearSessionExpiredMessage,
    }),
    [
      user,
      status,
      sessionExpiredMessage,
      login,
      register,
      logout,
      refreshSession,
      clearSessionExpiredMessage,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
