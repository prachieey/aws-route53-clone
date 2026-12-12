"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import { AuthProvider } from "@/features/auth";
import { ThemeProvider } from "@/features/theme";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>{children}</AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
