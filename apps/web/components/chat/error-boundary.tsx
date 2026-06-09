"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  error: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorBoundary({ error, onRetry, className }: ErrorBoundaryProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 p-8 text-center",
        className
      )}
    >
      <AlertCircle className="size-12 text-destructive" />
      <div className="space-y-2">
        <h3 className="text-lg font-semibold">出现错误</h3>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-2 size-4" />
          重试
        </Button>
      )}
    </div>
  );
}
