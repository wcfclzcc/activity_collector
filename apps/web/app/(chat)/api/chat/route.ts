import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { runAgent } from "@/lib/ai/agent";
import { createConversation, createMessage, getConversation, getMessages } from "@/lib/db/queries";

interface ChatRequestMessagePart {
  type: string;
  text?: string;
}

interface ChatRequestMessage {
  role: string;
  content?: string;
  parts?: ChatRequestMessagePart[];
}

function extractText(message: ChatRequestMessage) {
  if (message.parts) {
    return message.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text ?? "")
      .join("");
  }
  return message.content ?? "";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: string;
      existingConversation?: boolean;
      message?: ChatRequestMessage;
      messages?: ChatRequestMessage[];
    };
    const messages = body.message ? [body.message] : (body.messages ?? []);

    // 从 messages 数组中提取所有消息
    let question = "";
    const allMessages: Array<{ role: string; content: string }> = [];

    for (const message of messages) {
      const content = extractText(message);

      if (content.trim()) {
        allMessages.push({ role: message.role, content });
      }
    }

    // 获取最后一条用户消息
    const lastUserMessage = [...messages].reverse().find((message) => message.role === "user");
    if (lastUserMessage) {
      question = extractText(lastUserMessage);
    }

    if (!question) {
      return NextResponse.json({ error: "No user message" }, { status: 400 });
    }

    const requestedConversationId = typeof body.id === "string" ? body.id.trim() : "";
    const conversationId = requestedConversationId || nanoid();
    const priorMessages: Array<{ role: string; content: string }> = [];

    if (requestedConversationId) {
      const existing = await getConversation(requestedConversationId);
      if (!existing) {
        if (body.existingConversation) {
          return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
        }
        await createConversation(conversationId, question);
        for (const msg of allMessages.slice(0, -1)) {
          if (msg.role !== "user" && msg.role !== "assistant") continue;
          await createMessage(
            nanoid(),
            conversationId,
            msg.role,
            msg.role === "user" ? "thinking" : "answer",
            msg.content,
          );
          priorMessages.push(msg);
        }
      } else {
        const storedMessages = await getMessages(requestedConversationId);
        for (const message of storedMessages) {
          if (message.role === "tool") continue;
          if (message.role === "assistant" && message.type !== "answer") continue;
          if (message.content.trim()) {
            priorMessages.push({ role: message.role, content: message.content });
          }
        }
      }
    } else {
      await createConversation(conversationId, question);

      for (const msg of allMessages.slice(0, -1)) {
        if (msg.role !== "user" && msg.role !== "assistant") continue;
        await createMessage(
          nanoid(),
          conversationId,
          msg.role,
          msg.role === "user" ? "thinking" : "answer",
          msg.content,
        );
        priorMessages.push(msg);
      }
    }

    await createMessage(nanoid(), conversationId, "user", "thinking", question);

    // 运行 Agent。完成状态由流式 Agent 在最终答案保存后更新，避免响应还在流式输出时提前标记完成。
    const { response } = await runAgent(question, conversationId, priorMessages);

    return response;
  } catch (error) {
    console.error("[Chat API] Error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: String(error) },
      { status: 500 },
    );
  }
}
