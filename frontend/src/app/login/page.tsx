"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/ui";
import { getSafeRedirectPath, LoginForm, useAuth } from "@/features/auth";

function LoginPageContent() {
  const { status } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = getSafeRedirectPath(searchParams.get("next"));

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(safeNext);
    }
  }, [status, router, safeNext]);

  if (status === "loading" || status === "authenticated") {
    return (
      <LoadingState
        message={
          status === "authenticated"
            ? "Redirecting to console..."
            : "Checking active session..."
        }
      />
    );
  }

  return <LoginForm onSuccess={() => router.replace(safeNext)} />;
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f2f3f3] px-4 py-12">
      <Suspense fallback={<LoadingState message="Loading sign in..." />}>
        <LoginPageContent />
      </Suspense>
    </div>
  );
}
