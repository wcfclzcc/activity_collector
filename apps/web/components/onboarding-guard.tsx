"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useElectron } from "@/components/electron-provider";

export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isElectron, isReady } = useElectron();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      sessionStorage.setItem("auth_token", token);
    }
  }, []);

  useEffect(() => {
    if (!isReady) return;
    if (!isElectron || !window.electron) {
      setChecking(false);
      return;
    }

    let canceled = false;

    async function checkOnboarding() {
      try {
        const config = await window.electron!.config.get();
        if (canceled) return;

        const completed = config.onboarding?.completed ?? false;
        if (!completed && pathname !== "/onboarding") {
          router.replace("/onboarding");
          return;
        }
        if (completed && pathname === "/onboarding") {
          router.replace("/");
          return;
        }
      } finally {
        if (!canceled) {
          setChecking(false);
        }
      }
    }

    checkOnboarding();
    return () => {
      canceled = true;
    };
  }, [isElectron, isReady, pathname, router]);

  if (!isReady || checking) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-500">
        正在检查首次引导状态...
      </div>
    );
  }

  return <>{children}</>;
}
