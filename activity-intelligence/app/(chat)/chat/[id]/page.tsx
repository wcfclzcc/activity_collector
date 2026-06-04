"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { Messages } from "@/components/chat/messages";
import { SidebarHistory } from "@/components/chat/sidebar-history";
import { Menu, X, Plus } from "lucide-react";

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

export default function ChatDetailPage() {
  const params = useParams();
  const conversationId = params.id as string;

  const [input, setInput] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [initialMessages, setInitialMessages] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // 加载历史消息
  useEffect(() => {
    fetchHistory();
  }, [conversationId]);

  const fetchHistory = async () => {
    try {
      console.log("[History] 加载对话:", conversationId);
      const response = await fetch(`/api/history/${conversationId}`);
      const data = await response.json();
      console.log("[History] 数据:", data);

      if (data.messages?.length) {
        // 转换为 useChat 的 UIMessage 格式
        const formatted = data.messages.map((m: any) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
          parts: [{ type: "text" as const, text: m.content }],
          createdAt: new Date(m.createdAt),
        }));
        console.log("[History] 格式化消息:", formatted.length);
        setInitialMessages(formatted);
      }
    } catch (error) {
      console.error("Failed to fetch history:", error);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // 使用 useChat 继续对话
  const { messages, sendMessage, setMessages, status, error } = useChat({
    api: "/api/chat",
    initialMessages,
    onError: (err) => {
      console.error("[Chat] onError:", err);
    },
  });

  // 当 initialMessages 加载完成后，手动设置消息
  useEffect(() => {
    if (initialMessages.length > 0 && messages.length === 0) {
      console.log("[Chat] 手动设置消息:", initialMessages.length);
      setMessages(initialMessages);
    }
  }, [initialMessages, messages.length, setMessages]);

  console.log("[Chat] messages:", messages.length, "initialMessages:", initialMessages.length);

  // 转换消息格式
  const convertedMessages: Message[] = [];

  for (const m of messages) {
    if (m.role === "user") {
      const textParts = m.parts?.filter((p: any) => p.type === "text") || [];
      convertedMessages.push({
        id: m.id,
        role: "user",
        type: "thinking",
        content: textParts.map((p: any) => p.text).join("") || m.content || "",
      });
    } else if (m.role === "assistant") {
      const parts = m.parts || [];

      for (const part of parts) {
        const partType = (part as any).type;
        const partAny = part as any;

        if (partType === "step-start") continue;

        if (partType.startsWith("tool-")) {
          const toolName = partType.replace("tool-", "");
          const isRunning = partAny.state === "running";
          const hasOutput = partAny.state === "output-available" && partAny.output;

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
        } else if (partType === "text") {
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

  const isLoading = status === "streaming" || status === "submitted";

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessage({ text: input });
    setInput("");
  };

  const handleNewChat = () => {
    window.location.href = "/";
  };

  if (isLoadingHistory) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <div className="text-muted-foreground">加载中...</div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh">
      {/* 侧边栏 */}
      <div
        className={`${
          sidebarOpen ? "w-64" : "w-0"
        } transition-all duration-300 overflow-hidden border-r bg-muted/30`}
      >
        <div className="flex flex-col h-full w-64">
          <div className="flex items-center justify-between p-3 border-b">
            <span className="text-sm font-medium">历史记录</span>
            <button
              onClick={() => setSidebarOpen(false)}
              className="p-1 hover:bg-muted rounded"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <SidebarHistory />
          </div>
        </div>
      </div>

      {/* 主内容区 */}
      <div className="flex-1 flex flex-col">
        <header className="border-b px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1 hover:bg-muted rounded"
          >
            <Menu className="size-5" />
          </button>
          <div className="flex-1">
            <h1 className="text-lg font-semibold">Activity Intelligence</h1>
            <p className="text-sm text-muted-foreground">
              对话 ID: {conversationId}
            </p>
          </div>
          <button
            onClick={handleNewChat}
            className="flex items-center gap-1 px-3 py-1.5 text-sm bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
          >
            <Plus className="size-4" />
            新对话
          </button>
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
              placeholder="继续对话..."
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
    </div>
  );
}
