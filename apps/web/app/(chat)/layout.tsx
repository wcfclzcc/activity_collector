import type { ReactNode } from "react";
import { ElectronProvider } from "@/components/electron-provider";
import { OnboardingGuard } from "@/components/onboarding-guard";

export default function ChatLayout({ children }: { children: ReactNode }) {
  return (
    <ElectronProvider>
      <OnboardingGuard>{children}</OnboardingGuard>
    </ElectronProvider>
  );
}
