"use client";

import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { Reasoning } from "@/components/ai-elements/reasoning";
import { ToolCall } from "@/components/ai-elements/tool";
import { ScreenshotPreview } from "@/components/chat/screenshot-preview";
import { cn } from "@/lib/utils";

interface Message {
  id: string;
  role: "user" | "assistant" | "tool";
  type:
    | "thinking"
    | "planning"
    | "plan"
    | "plan_step"
    | "tool_call"
    | "tool_result"
    | "synthesis"
    | "verification"
    | "answer";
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
  const prevMessagesLengthRef = useRef(0);

  // 只在消息数量变化或最后一条消息内容变化时滚动
  useEffect(() => {
    if (scrollRef.current && messages.length > 0) {
      const lastMessage = messages[messages.length - 1];
      const isNewMessage = messages.length !== prevMessagesLengthRef.current;
      const isStreaming = lastMessage?.isStreaming;

      if (isNewMessage || isStreaming) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }
    prevMessagesLengthRef.current = messages.length;
  }, [messages]);

  return (
    <div ref={scrollRef} className={cn("flex-1 overflow-y-auto", className)}>
      <div className="max-w-3xl mx-auto px-4 pt-4 pb-8 space-y-4">
        {messages.map((message) => (
          <MessageItem key={message.id} message={message} />
        ))}
      </div>
    </div>
  );
}

export function isReasoningMessageType(type: Message["type"]) {
  return ["thinking", "planning", "plan", "plan_step", "synthesis", "verification"].includes(type);
}

const MessageItem = React.memo(function MessageItem({ message }: { message: Message }) {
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

  if (isReasoningMessageType(message.type)) {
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
              <button
                type="button"
                className="block rounded-lg hover:ring-2 hover:ring-primary"
                onClick={() => props.src && setPreviewSrc(props.src)}
              >
                <img
                  {...props}
                  alt={props.alt || "对话截图"}
                  className="max-w-[200px] rounded-lg transition-all"
                />
              </button>
            ),
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>
      {previewSrc && (
        <ScreenshotPreview src={previewSrc} isOpen={true} onClose={() => setPreviewSrc(null)} />
      )}
    </>
  );
});
