"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, LogOut, Menu, User } from "lucide-react";
import { Dropdown, useToast } from "@/components/ui";
import { useAuth } from "@/features/auth";

export interface ConsoleHeaderProps {
  onOpenMobileMenu: () => void;
}

export function ConsoleHeader({ onOpenMobileMenu }: ConsoleHeaderProps) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();

  const handleLogout = async () => {
    try {
      await logout();
      toast.info("Signed out", "Your console session has been closed.");
    } catch {
      toast.info("Signed out", "Your local session has been cleared.");
    } finally {
      router.replace("/login");
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-[#3a4553] bg-[#232f3e] px-3 text-white sm:px-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded p-1.5 text-[#d5dbdb] hover:bg-[#314052] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff9900] md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <Link
          href="/"
          className="flex items-center gap-2 rounded px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff9900]"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded bg-[#ff9900] text-[#16191f]">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-white">
            Route 53
          </span>
          <span className="hidden text-xs text-[#aab7b8] sm:inline">
            DNS Management Console
          </span>
        </Link>
      </div>

      <div className="flex items-center gap-3">
        <span
          className="hidden items-center rounded border border-[#414d5c] bg-[#1b2531] px-2.5 py-0.5 text-xs font-medium text-[#d5dbdb] sm:inline-flex"
          title="Route 53 does not require region selection"
        >
          Global
        </span>

        {user ? (
          <Dropdown
            triggerAriaLabel="Account menu"
            triggerClassName="text-white hover:bg-[#314052]"
            triggerLabel={
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4 text-[#ff9900]" aria-hidden="true" />
                <span className="max-w-36 truncate text-xs sm:text-sm">
                  {user.full_name}
                </span>
              </span>
            }
            header={
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#16191f]">
                  {user.full_name}
                </p>
                <p className="truncate text-xs text-[#545b64]">{user.email}</p>
              </div>
            }
            items={[
              {
                id: "sign-out",
                label: "Sign out",
                icon: <LogOut className="h-4 w-4" />,
                danger: true,
                onSelect: () => {
                  void handleLogout();
                },
              },
            ]}
          />
        ) : null}
      </div>
    </header>
  );
}
