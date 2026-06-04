import { NextResponse } from "next/server";
import { runAgent } from "@/lib/ai/agent";
import { createConversation, updateConversation, createMessage } from "@/lib/db/queries";
import { nanoid } from "nanoid";

export async function POST(request: Request) {
  console.log("[Chat API] === 收到 POST 请求 ===");
  try {
    const body = await request.json();
    const { messages } = body;
    console.log("[Chat API] 消息数量:", messages?.length);

    // 从 messages 数组中提取所有消息
    let question = "";
    const allMessages: Array<{ role: string; content: string }> = [];

    if (messages?.length) {
      for (const m of messages) {
        let content = "";
        if (m.parts) {
          const textParts = m.parts.filter((p: any) => p.type === "text");
          content = textParts.map((p: any) => p.text).join("");
        } else if (m.content) {
          content = m.content;
        }

        if (content.trim()) {
          allMessages.push({ role: m.role, content });
        }
      }

      // 获取最后一条用户消息
      const lastUserMessage = [...messages].reverse().find((m: any) => m.role === "user");
      if (lastUserMessage) {
        if (lastUserMessage.parts) {
          const textParts = lastUserMessage.parts.filter((p: any) => p.type === "text");
          question = textParts.map((p: any) => p.text).join("");
        } else if (lastUserMessage.content) {
          question = lastUserMessage.content;
        }
      }
    }

    console.log("[Chat API] 提取到问题:", question);
    console.log("[Chat API] 历史消息数:", allMessages.length);

    if (!question) {
      console.log("[Chat API] 没有用户消息内容");
      return NextResponse.json({ error: "No user message" }, { status: 400 });
    }

    const conversationId = nanoid();

    // 保存对话记录和历史消息
    try {
      await createConversation(conversationId, question);

      // 保存所有历史消息
      for (const msg of allMessages) {
        await createMessage(
          nanoid(),
          conversationId,
          msg.role as "user" | "assistant",
          msg.role === "user" ? "thinking" : "answer",
          msg.content
        );
      }

      console.log("[Chat API] 对话记录已保存:", conversationId, "消息数:", allMessages.length);
    } catch (e) {
      console.warn("[Chat API] 对话记录保存失败:", e);
    }

    // 运行 Agent
    const { response } = await runAgent(question, conversationId);

    // 更新对话状态
    try {
      await updateConversation(conversationId, { status: "completed" });
    } catch (e) {
      console.warn("[Chat API] 对话状态更新失败:", e);
    }

    return response;
  } catch (error) {
    console.error("[Chat API] Error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: String(error) },
      { status: 500 }
    );
  }
}
