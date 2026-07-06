"use client";

import { MessageSquare, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { authFetch, parseJsonResponse } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface ConversationPreview {
  id: string;
  question: string;
  answerPreview: string | null;
  status: string;
  toolCallsCount: number;
  createdAt: string;
}

interface SidebarHistoryProps {
  className?: string;
}

export function SidebarHistory({ className }: SidebarHistoryProps) {
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let canceled = false;

    const fetchHistory = async () => {
      try {
        const response = await authFetch("/api/history?limit=50");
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

  const handleDelete = async (id: string) => {
    try {
      const response = await authFetch(`/api/history/${id}`, { method: "DELETE" });
      await parseJsonResponse<{ success: boolean }>(response);
      setConversations((prev) => prev.filter((c) => c.id !== id));
    } catch (error) {
      console.error("Failed to delete conversation:", error);
    }
  };

  if (isLoading) {
    return <div className={cn("p-4 text-sm text-muted-foreground", className)}>åŠ è½½ä¸­...</div>;
  }

  if (conversations.length === 0) {
    return (
      <div className={cn("p-4 text-sm text-muted-foreground", className)}>æš‚æ— åŽ†å²è®°å½•</div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1 p-2", className)}>
      <h3 className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">
        历史对话
      </h3>
      {conversations.map((conv) => (
        <div
          key={conv.id}
          className="group flex items-center gap-2 rounded-md px-2 py-2 hover:bg-muted"
        >
          <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
          <Link href={`/chat/${conv.id}`} className="flex-1 min-w-0">
            <div className="text-sm truncate">{conv.question}</div>
            <div className="text-xs text-muted-foreground">
              {new Date(conv.createdAt).toLocaleDateString("zh-CN")}
            </div>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="opacity-0 group-hover:opacity-100 size-6"
            onClick={() => handleDelete(conv.id)}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      ))}
    </div>
  );
}
