"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { Menu, Plus, Settings, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Messages } from "@/components/chat/messages";
import { SidebarHistory } from "@/components/chat/sidebar-history";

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

export default function ChatPage() {
  const [input, setInput] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // 从 URL 获取 token
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      setAuthToken(token);
      // 保存到 sessionStorage 以便其他请求使用
      sessionStorage.setItem("auth_token", token);
    }
  }, []);

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      headers: authToken ? { "x-auth-token": authToken } : undefined,
    }),
  });

  // 使用 useMemo 缓存转换后的消息，避免每次渲染都重新计算
  const convertedMessages: Message[] = useMemo(() => {
    const result: Message[] = [];

    for (const m of messages) {
      if (m.role === "user") {
        const textParts = m.parts?.filter((p: any) => p.type === "text") || [];
        result.push({
          id: m.id,
          role: "user",
          type: "thinking",
          content: textParts.map((p: any) => p.text).join(""),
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

            result.push({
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
              result.push({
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

    return result;
  }, [messages]);

  const isLoading = status === "streaming" || status === "submitted";

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessage({ text: input });
    setInput("");
  };

  const handleNewChat = () => {
    window.location.reload();
  };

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
            <button onClick={() => setSidebarOpen(false)} className="p-1 hover:bg-muted rounded">
              <X className="size-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <SidebarHistory />
          </div>
          <div className="border-t p-3">
            <a
              href="/settings"
              className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground hover:bg-muted rounded-md"
            >
              <Settings className="size-4" />
              设置
            </a>
          </div>
        </div>
      </div>

      {/* 主内容区 */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="border-b px-4 py-2.5 flex items-center gap-3 bg-background">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 hover:bg-muted rounded-md"
          >
            <Menu className="size-4" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-semibold truncate">Activity Intelligence</h1>
          </div>
          <button
            onClick={handleNewChat}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
          >
            <Plus className="size-3.5" />
            新对话
          </button>
        </header>

        {error && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-red-700 text-sm">
            错误: {error.message}
          </div>
        )}

        <Messages messages={convertedMessages} />

        <form onSubmit={onSubmit} className="border-t bg-background">
          <div className="max-w-3xl mx-auto p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="输入问题..."
                className="flex-1 border rounded-lg px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={isLoading}
                className="bg-blue-500 text-white px-5 py-2.5 rounded-lg hover:bg-blue-600 disabled:opacity-50 text-sm font-medium"
              >
                {isLoading ? "思考中..." : "发送"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
