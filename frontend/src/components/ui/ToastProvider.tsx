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
import Flashbar, {
  type FlashbarProps,
} from "@cloudscape-design/components/flashbar";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastInput {
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs?: number;
}

export interface ToastItem extends ToastInput {
  id: string;
}

export interface ToastContextValue {
  addToast: (toast: ToastInput) => string;
  dismissToast: (id: string) => void;
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: ToastInput): string => {
      counterRef.current += 1;
      const id = `toast-${counterRef.current}`;
      const durationMs = toast.durationMs ?? 5000;

      setToasts((prev) => [...prev, { ...toast, id }]);

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      addToast,
      dismissToast,
      success: (title, description) =>
        addToast({ variant: "success", title, description }),
      error: (title, description) =>
        addToast({ variant: "error", title, description }),
      info: (title, description) =>
        addToast({ variant: "info", title, description }),
      warning: (title, description) =>
        addToast({ variant: "warning", title, description }),
    }),
    [addToast, dismissToast]
  );

  const flashbarItems: FlashbarProps.MessageDefinition[] = useMemo(
    () =>
      toasts.map((toast) => ({
        id: toast.id,
        type: toast.variant,
        header: toast.title,
        content: toast.description,
        dismissible: true,
        dismissLabel: "Dismiss notification",
        onDismiss: () => dismissToast(toast.id),
      })),
    [toasts, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {flashbarItems.length > 0 ? (
        <div
          aria-live="polite"
          aria-label="Notifications"
          className="pointer-events-none fixed right-4 bottom-12 z-40 w-[calc(100vw-2rem)] max-w-lg"
        >
          <div className="pointer-events-auto">
            <Flashbar items={flashbarItems} stackItems />
          </div>
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return ctx;
}
