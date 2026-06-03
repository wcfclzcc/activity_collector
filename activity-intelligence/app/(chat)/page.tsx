"use client";

import { useChat } from "@ai-sdk/react";
import { Messages } from "@/components/chat/messages";
import { useState } from "react";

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

export default function ChatPage() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error } = useChat({
    api: "/api/chat",
    onError: (err) => {
      console.error("[Chat] onError:", err);
    },
  });

  // 转换消息格式（支持工具调用展示）
  const convertedMessages: Message[] = [];

  for (const m of messages) {
    console.log("[Chat] 处理消息:", { id: m.id, role: m.role, partsCount: m.parts?.length });

    if (m.role === "user") {
      // 用户消息
      const textParts = m.parts?.filter((p: any) => p.type === "text") || [];
      convertedMessages.push({
        id: m.id,
        role: "user",
        type: "thinking",
        content: textParts.map((p: any) => p.text).join(""),
      });
    } else if (m.role === "assistant") {
      // 助手消息 - 解析 parts
      const parts = m.parts || [];
      console.log("[Chat] 助手消息 parts:", JSON.stringify(parts, null, 2).substring(0, 2000));

      for (const part of parts) {
        const partType = (part as any).type;
        const partAny = part as any;

        // 跳过 step-start
        if (partType === "step-start") continue;

        // 工具调用: type 格式为 "tool-{toolName}"
        if (partType.startsWith("tool-")) {
          const toolName = partType.replace("tool-", "");
          const isRunning = partAny.state === "running";
          const hasOutput = partAny.state === "output-available" && partAny.output;

          // 工具调用卡片（包含参数和结果）
          convertedMessages.push({
            id: partAny.toolCallId || `${m.id}-${toolName}`,
            role: "assistant",
            type: "tool_call",
            content: `调用工具: ${toolName}`,
            toolName: toolName,
            toolInput: partAny.input,
            toolOutput: hasOutput ? partAny.output : undefined,
            isStreaming: isRunning,
          });
        }
        // 文本内容
        else if (partType === "text") {
          const text = partAny.text || "";
          if (text.trim()) {
            convertedMessages.push({
              id: `${m.id}-text`,
              role: "assistant",
              type: "answer",
              content: text,
            });
          }
        }
      }
    }
  }

  console.log("[Chat] 转换后消息数:", convertedMessages.length);

  const isLoading = status === "streaming" || status === "submitted";

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessage({ text: input });
    setInput("");
  };

  return (
    <div className="flex flex-col h-dvh">
      <header className="border-b px-4 py-3">
        <h1 className="text-lg font-semibold">Activity Intelligence</h1>
        <p className="text-sm text-muted-foreground">
          个人电脑工作记忆系统 - AI 助手
        </p>
      </header>

      {error && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-red-700 text-sm">
          错误: {error.message}
        </div>
      )}

      <Messages messages={convertedMessages} />

      <form onSubmit={onSubmit} className="border-t p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入问题..."
            className="flex-1 border rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading}
            className="bg-blue-500 text-white px-6 py-2 rounded-lg hover:bg-blue-600 disabled:opacity-50"
          >
            {isLoading ? "思考中..." : "发送"}
          </button>
        </div>
      </form>
    </div>
  );
}
