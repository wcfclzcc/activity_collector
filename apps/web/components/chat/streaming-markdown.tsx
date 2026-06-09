"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface StreamingMarkdownProps {
  content: string;
  isStreaming?: boolean;
  className?: string;
}

export function StreamingMarkdown({ content, isStreaming, className }: StreamingMarkdownProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isStreaming && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [content, isStreaming]);

  return (
    <div
      ref={containerRef}
      className={cn("prose prose-sm dark:prose-invert max-w-none", className)}
    >
      {content.split("\n").map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      {isStreaming && <span className="animate-pulse">▊</span>}
    </div>
  );
}
