"use client";

import { Shimmer } from "@/components/ai-elements/shimmer";
import { cn } from "@/lib/utils";

interface LoadingIndicatorProps {
  message?: string;
  className?: string;
}

export function LoadingIndicator({ message = "AI 正在思考...", className }: LoadingIndicatorProps) {
  return (
    <div className={cn("flex items-center gap-2 p-4 text-muted-foreground", className)}>
      <div className="flex gap-1">
        <span className="size-2 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:-0.3s]" />
        <span className="size-2 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:-0.15s]" />
        <span className="size-2 rounded-full bg-muted-foreground/50 animate-bounce" />
      </div>
      <Shimmer className="text-sm">{message}</Shimmer>
    </div>
  );
}
