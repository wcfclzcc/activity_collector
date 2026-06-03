"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Reasoning } from "@/components/ai-elements/reasoning";
import { ToolCall } from "@/components/ai-elements/tool";
import { ScreenshotPreview } from "@/components/chat/screenshot-preview";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";

interface Message {
  id: string;
  role: "user" | "assistant" | "tool";
  type: "thinking" | "tool_call" | "tool_result" | "answer";
  content: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: Record<string, unknown>;
  isStreaming?: boolean;
}

interface MessagesProps {
  messages: Message[];
  className?: string;
}

export function Messages({ messages, className }: MessagesProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <div ref={scrollRef} className={cn("flex-1 overflow-y-auto p-4", className)}>
      <div className="max-w-3xl mx-auto space-y-4">
        {messages.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
      </div>
    </div>
  );
}

function MessageItem({ message }: { message: Message }) {
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-lg bg-primary px-4 py-2 text-primary-foreground">
          {message.content}
        </div>
      </div>
    );
  }

  if (message.type === "thinking") {
    return <Reasoning content={message.content} isStreaming={message.isStreaming} />;
  }

  if (message.type === "tool_call") {
    return (
      <ToolCall
        toolName={message.toolName || "unknown"}
        state={message.isStreaming ? "running" : "completed"}
        input={message.toolInput}
        output={message.toolOutput}
      />
    );
  }

  if (message.type === "tool_result") {
    return (
      <ToolCall
        toolName={message.toolName || "unknown"}
        state="completed"
        output={message.toolOutput}
      />
    );
  }

  // answer - 支持图片点击预览
  return (
    <>
      <div className="prose prose-sm dark:prose-invert max-w-none">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeRaw]}
          components={{
            img: ({ node, ...props }) => (
              <img
                {...props}
                className="max-w-[200px] rounded-lg cursor-pointer hover:ring-2 hover:ring-primary transition-all"
                onClick={() => props.src && setPreviewSrc(props.src)}
                style={{ cursor: "pointer" }}
              />
            ),
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>
      {previewSrc && (
        <ScreenshotPreview
          src={previewSrc}
          isOpen={true}
          onClose={() => setPreviewSrc(null)}
        />
      )}
    </>
  );
}
