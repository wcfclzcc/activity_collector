"use client";

import { ArrowLeft, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { authFetch, parseJsonResponse } from "@/lib/auth";

interface ConversationPreview {
  id: string;
  question: string;
  answerPreview: string | null;
  status: string;
  toolCallsCount: number;
  createdAt: string;
}

export default function HistoryPage() {
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let canceled = false;

    const fetchHistory = async () => {
      try {
        const response = await authFetch("/api/history?limit=100");
        const data = await parseJsonResponse<{ conversations: ConversationPreview[] }>(response);
        if (!canceled) {
          setConversations(data.conversations);
        }
      } catch (error) {
        console.error("Failed to fetch history:", error);
      } finally {
        if (!canceled) {
          setIsLoading(false);
        }
      }
    };

    fetchHistory();

    return () => {
      canceled = true;
    };
  }, []);

  return (
    <div className="container max-w-4xl py-8">
      <div className="flex items-center gap-4 mb-8">
        <Link href="/">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="size-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">历史对话</h1>
      </div>

      {isLoading ? (
        <div className="text-center text-muted-foreground">加载中...</div>
      ) : conversations.length === 0 ? (
        <div className="text-center text-muted-foreground">暂无历史记录</div>
      ) : (
        <div className="grid gap-4">
          {conversations.map((conv) => (
            <Link
              key={conv.id}
              href={`/chat/${conv.id}`}
              className="block rounded-lg border p-4 hover:bg-muted transition-colors"
            >
              <div className="flex items-start gap-3">
                <MessageSquare className="size-5 mt-0.5 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{conv.question}</div>
                  {conv.answerPreview && (
                    <div className="mt-1 text-sm text-muted-foreground line-clamp-2">
                      {conv.answerPreview}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
                    <span>{new Date(conv.createdAt).toLocaleString("zh-CN")}</span>
                    <span>{conv.toolCallsCount} 次工具调用</span>
                    <span
                      className={
                        conv.status === "completed"
                          ? "text-green-600"
                          : conv.status === "failed"
                            ? "text-red-600"
                            : "text-yellow-600"
                      }
                    >
                      {conv.status === "completed"
                        ? "已完成"
                        : conv.status === "failed"
                          ? "失败"
                          : "进行中"}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
