import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/agent", () => ({
  runAgent: vi.fn(async (_question: string, conversationId: string) => ({
    response: new Response("ok", {
      status: 200,
      headers: { "x-conversation-id": conversationId },
    }),
    conversationId,
  })),
}));

vi.mock("@/lib/db/queries", () => ({
  createConversation: vi.fn(async () => undefined),
  createMessage: vi.fn(async () => undefined),
  getConversation: vi.fn(async () => null),
  getMessages: vi.fn(async () => []),
}));

import { runAgent } from "@/lib/ai/agent";
import { createConversation, getConversation } from "@/lib/db/queries";
import { POST } from "../../../app/(chat)/api/chat/route";

function chatRequest(body: Record<string, unknown>) {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("chat route conversation id handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a new conversation when the client sends a new chat id", async () => {
    const response = await POST(
      chatRequest({
        id: "client-new-chat-id",
        messages: [
          {
            role: "user",
            parts: [{ type: "text", text: "最近主要在做什么事情，干了哪些事情" }],
          },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(getConversation).toHaveBeenCalledWith("client-new-chat-id");
    expect(createConversation).toHaveBeenCalledWith(
      "client-new-chat-id",
      "最近主要在做什么事情，干了哪些事情",
    );
    expect(runAgent).toHaveBeenCalledWith(
      "最近主要在做什么事情，干了哪些事情",
      "client-new-chat-id",
      [],
    );
  });

  it("keeps missing existing conversations as an explicit error", async () => {
    const response = await POST(
      chatRequest({
        id: "missing-history-id",
        existingConversation: true,
        message: {
          role: "user",
          parts: [{ type: "text", text: "继续刚才的问题" }],
        },
      }),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Conversation not found" });
    expect(createConversation).not.toHaveBeenCalled();
    expect(runAgent).not.toHaveBeenCalled();
  });
});
