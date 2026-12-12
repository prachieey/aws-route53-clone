"use client";

import { useState, type ReactNode } from "react";
import { RequireAuth } from "@/features/auth";
import { ConsoleHeader } from "./ConsoleHeader";
import { ConsoleSidebar } from "./ConsoleSidebar";

export interface ConsoleShellProps {
  children: ReactNode;
}

export function ConsoleShell({ children }: ConsoleShellProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <RequireAuth>
      <div className="flex min-h-screen flex-col bg-[#f2f3f3]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-1.5 focus:text-sm focus:font-semibold focus:text-[#0972d3] focus:shadow"
        >
          Skip to main content
        </a>

        <ConsoleHeader onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />

        <div className="flex flex-1">
          <ConsoleSidebar
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
            isMobileOpen={isMobileMenuOpen}
            onCloseMobile={() => setIsMobileMenuOpen(false)}
          />

          <main
            id="main-content"
            className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"
          >
            <div className="mx-auto max-w-7xl">{children}</div>
          </main>
        </div>
      </div>
    </RequireAuth>
  );
}
