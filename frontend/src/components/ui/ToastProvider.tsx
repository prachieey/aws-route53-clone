"use client";

import {
  createContext,
  useCallback,
  useContext,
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
    container: "border-[#037f0c] bg-[#f2f8f0] text-[#16191f]",
    icon: <CheckCircle2 className="h-4 w-4 text-[#037f0c]" aria-hidden="true" />,
  },
  error: {
    container: "border-[#d13212] bg-[#fdf3f1] text-[#16191f]",
    icon: <AlertCircle className="h-4 w-4 text-[#d13212]" aria-hidden="true" />,
  },
  warning: {
    container: "border-[#b86e00] bg-[#fffaf0] text-[#16191f]",
    icon: (
      <AlertTriangle className="h-4 w-4 text-[#b86e00]" aria-hidden="true" />
    ),
  },
  info: {
    container: "border-[#0972d3] bg-[#f2f8fd] text-[#16191f]",
    icon: <Info className="h-4 w-4 text-[#0972d3]" aria-hidden="true" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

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
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const style = variantStyles[toast.variant];
          return (
            <div
              key={toast.id}
              role={toast.variant === "error" ? "alert" : "status"}
              className={`pointer-events-auto flex items-start gap-2.5 rounded border-l-4 border border-[#d5dbdb] p-3.5 shadow-md ${style.container}`}
            >
              <div className="mt-0.5 shrink-0">{style.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs text-[#545b64]">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 text-[#545b64] hover:bg-black/5 hover:text-[#16191f]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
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
