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
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastInput {
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
}

interface ToastContextValue {
  addToast: (toast: ToastInput) => string;
  dismissToast: (id: string) => void;
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const variantStyles: Record<
  ToastVariant,
  { container: string; icon: ReactNode }
> = {
  success: {
    container: "bg-[#037f0c] text-white",
    icon: <CheckCircle2 className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  error: {
    container: "bg-[#d91515] text-white",
    icon: <AlertCircle className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  warning: {
    container: "bg-[#8d6605] text-white",
    icon: <AlertTriangle className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  info: {
    container: "bg-[#0972d3] text-white",
    icon: <Info className="h-4 w-4 text-white" aria-hidden="true" />,
  },
};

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

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Cloudscape Flashbar notification region (positioned below modals and away from top-right page actions) */}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-12 z-40 flex w-[calc(100vw-2rem)] max-w-md flex-col gap-2"
      >
        {toasts.map((toast) => {
          const style = variantStyles[toast.variant];
          return (
            <div
              key={toast.id}
              role={toast.variant === "error" ? "alert" : "status"}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-[12px] px-4 py-3 shadow-lg ${style.container}`}
            >
              <div className="mt-0.5 shrink-0">{style.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-5 font-bold">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-[13px] leading-4 text-white/95">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-[6px] p-1 text-white/85 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
