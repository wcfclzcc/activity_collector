"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Messages } from "@/components/chat/messages";
import { LoadingIndicator } from "@/components/chat/loading-indicator";

interface Message {
  id: string;
  role: "user" | "assistant" | "tool";
  type: "thinking" | "tool_call" | "tool_result" | "answer";
  content: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: Record<string, unknown>;
}

interface Conversation {
  id: string;
  question: string;
  answer: string | null;
  status: string;
  createdAt: string;
}

export default function ChatDetailPage() {
  const params = useParams();
  const id = params.id as string;

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchConversation();
  }, [id]);

  const fetchConversation = async () => {
    try {
      const response = await fetch(`/api/history/${id}`);
      const data = await response.json();

      setConversation(data.conversation);
      setMessages(data.messages || []);
    } catch (error) {
      console.error("Failed to fetch conversation:", error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col h-screen">
        <header className="border-b p-4">
          <div className="flex items-center gap-4">
            <Link href="/">
              <Button variant="ghost" size="icon">
                <ArrowLeft className="size-4" />
              </Button>
            </Link>
            <h1 className="text-lg font-semibold">加载中...</h1>
          </div>
        </header>
        <LoadingIndicator />
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="flex flex-col h-screen">
        <header className="border-b p-4">
          <div className="flex items-center gap-4">
            <Link href="/">
              <Button variant="ghost" size="icon">
                <ArrowLeft className="size-4" />
              </Button>
            </Link>
            <h1 className="text-lg font-semibold">对话不存在</h1>
          </div>
        </header>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen">
      <header className="border-b p-4">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="size-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold truncate max-w-md">
              {conversation.question}
            </h1>
            <p className="text-xs text-muted-foreground">
              {new Date(conversation.createdAt).toLocaleString("zh-CN")}
            </p>
          </div>
        </div>
      </header>

      <Messages messages={messages} />
    </div>
  );
}
