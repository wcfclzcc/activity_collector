"use client";

import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface MultimodalInputProps {
  onSubmit: (message: string) => void;
  isLoading?: boolean;
  className?: string;
}

export function MultimodalInput({ onSubmit, isLoading, className }: MultimodalInputProps) {
  const [input, setInput] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    onSubmit(input.trim());
    setInput("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "flex items-end gap-2 border-t p-4",
        className
      )}
    >
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
        placeholder="输入问题，例如：生成今天的日报"
        className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
        rows={1}
        disabled={isLoading}
      />
      <Button type="submit" size="icon" disabled={!input.trim() || isLoading}>
        <Send className="size-4" />
      </Button>
    </form>
  );
}
