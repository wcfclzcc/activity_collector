import { NextResponse } from "next/server";
import { runAgent } from "@/lib/ai/agent";
import { nanoid } from "nanoid";

// PostgreSQL 对话历史（可选）
let dbQueries: typeof import("@/lib/db/queries") | null = null;

if (process.env.DATABASE_URL) {
  try {
    dbQueries = await import("@/lib/db/queries");
  } catch {
    console.warn("[Chat API] PostgreSQL 连接失败");
  }
}

export async function POST(request: Request) {
  console.log("[Chat API] === 收到 POST 请求 ===");
  try {
    const body = await request.json();
    const { messages } = body;
    console.log("[Chat API] 消息数量:", messages?.length);

    // 从 messages 数组中提取最后一条用户消息
    let question = "";

    if (messages?.length) {
      const lastUserMessage = messages.filter((m: any) => m.role === "user").pop();
      if (lastUserMessage?.parts) {
        const textParts = lastUserMessage.parts.filter((p: any) => p.type === "text");
        question = textParts.map((p: any) => p.text).join("");
      } else if (lastUserMessage?.content) {
        question = lastUserMessage.content;
      }
    }

    console.log("[Chat API] 提取到问题:", question);

    if (!question) {
      console.log("[Chat API] 没有用户消息内容");
      return NextResponse.json({ error: "No user message" }, { status: 400 });
    }

    const conversationId = nanoid();

    // 保存对话记录（如果 PostgreSQL 可用）
    if (dbQueries) {
      try {
        await dbQueries.createConversation(conversationId, question);
      } catch (e) {
        console.warn("[Chat API] 对话记录保存失败:", e);
      }
    }

    // 运行 Agent
    const { response } = await runAgent(question, conversationId);

    return response;
  } catch (error) {
    console.error("[Chat API] Error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: String(error) },
      { status: 500 }
    );
  }
}
