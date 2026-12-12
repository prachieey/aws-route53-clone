"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoadingState } from "@/components/ui";
import { useAuth } from "./AuthProvider";

export interface RequireAuthProps {
  children: ReactNode;
}

export function RequireAuth({ children }: RequireAuthProps) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      const target =
        pathname && pathname !== "/" && pathname !== "/login"
          ? `/login?next=${encodeURIComponent(pathname)}`
          : "/login";
      router.replace(target);
    }
  }, [status, router, pathname]);

  if (status === "loading") {
    return <LoadingState fullPage message="Verifying your session..." />;
  }

  if (status === "unauthenticated") {
    return <LoadingState fullPage message="Redirecting to sign in..." />;
  }

  return <>{children}</>;
}
