"use client";

import { useState } from "react";
import { ChevronDown, Wrench, CheckCircle, Clock, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { CodeBlock } from "./code-block";

interface ToolCallProps {
  toolName: string;
  state: "running" | "completed" | "error";
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  errorText?: string;
  className?: string;
}

const statusLabels = {
  running: "运行中",
  completed: "已完成",
  error: "错误",
};

const statusIcons = {
  running: <Clock className="size-4 animate-pulse" />,
  completed: <CheckCircle className="size-4 text-green-600" />,
  error: <XCircle className="size-4 text-red-600" />,
};

export function ToolCall({ toolName, state, input, output, errorText, className }: ToolCallProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className={cn("group not-prose mb-4 w-full rounded-md border", className)}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between gap-4 p-3"
      >
        <div className="flex items-center gap-2">
          <Wrench className="size-4 text-muted-foreground" />
          <span className="font-medium text-sm">{toolName}</span>
          <Badge variant="secondary" className="gap-1.5 rounded-full text-xs">
            {statusIcons[state]}
            {statusLabels[state]}
          </Badge>
        </div>
        <ChevronDown
          className={cn(
            "size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180",
            isOpen && "rotate-180"
          )}
        />
      </button>

      {isOpen && (
        <div className="space-y-4 p-4 text-popover-foreground animate-in slide-in-from-top-2">
          {input && (
            <div className="space-y-2 overflow-hidden">
              <h4 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
                参数
              </h4>
              <div className="rounded-md bg-muted/50">
                <CodeBlock code={JSON.stringify(input, null, 2)} language="json" />
              </div>
            </div>
          )}

          {(output || errorText) && (
            <div className="space-y-2">
              <h4 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
                {errorText ? "错误" : "结果"}
              </h4>
              <div
                className={cn(
                  "overflow-x-auto rounded-md text-xs",
                  errorText && "bg-destructive/10 text-destructive"
                )}
              >
                {errorText && <div className="p-2">{errorText}</div>}
                {output && (
                  <CodeBlock code={JSON.stringify(output, null, 2)} language="json" />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
