"use client";

import { cn } from "@/lib/utils";

interface ShimmerProps {
  className?: string;
  duration?: number;
  children?: React.ReactNode;
}

export function Shimmer({ className, duration = 1, children }: ShimmerProps) {
  return (
    <span
      className={cn("animate-pulse", className)}
      style={{ animationDuration: `${duration}s` }}
    >
      {children || "思考中..."}
    </span>
  );
}
