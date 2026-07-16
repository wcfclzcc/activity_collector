"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Shimmer } from "./shimmer";

interface ReasoningProps {
  content: string;
  isStreaming?: boolean;
  duration?: number;
  className?: string;
}

export function Reasoning({ content, isStreaming, duration, className }: ReasoningProps) {
  const [isOpen, setIsOpen] = useState(isStreaming ?? false);

  return (
    <div className={cn("not-prose", className)}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 text-muted-foreground text-sm hover:text-foreground transition-colors"
      >
        {isStreaming ? (
          <Shimmer className="font-medium" duration={1}>
            思考中...
          </Shimmer>
        ) : duration ? (
          <span>思考了 {duration} 秒</span>
        ) : (
          <span>思考过程</span>
        )}
        <ChevronDown
          className={cn("size-4 transition-transform", isOpen ? "rotate-180" : "rotate-0")}
        />
      </button>

      {isOpen && (
        <div className="mt-2 animate-in fade-in-0 duration-200 text-muted-foreground/60">
          <div className="max-h-[200px] overflow-y-auto rounded-lg border border-border/20 bg-muted/30 px-3 py-2 text-xs leading-relaxed">
            {content}
          </div>
        </div>
      )}
    </div>
  );
}
