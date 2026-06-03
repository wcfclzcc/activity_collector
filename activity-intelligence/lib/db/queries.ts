import { eq, desc } from "drizzle-orm";
import { getDb } from "./index";
import { conversations, messages, analysisCache } from "./schema";
import type { Conversation, Message, ConversationPreview } from "@/types/conversation";

// ============ 对话相关查询 ============

export async function createConversation(
  id: string,
  question: string
): Promise<Conversation> {
  const db = getDb();
  const now = new Date();

  await db.insert(conversations).values({
    id,
    question,
    status: "pending",
    createdAt: now,
  });

  return {
    id,
    question,
    answer: null,
    intent: null,
    timeRangeStart: null,
    timeRangeEnd: null,
    toolCallsCount: 0,
    status: "pending",
    createdAt: now,
    updatedAt: null,
  };
}

export async function updateConversation(
  id: string,
  updates: Partial<Pick<Conversation, "answer" | "intent" | "status" | "toolCallsCount" | "timeRangeStart" | "timeRangeEnd">>
): Promise<void> {
  const db = getDb();
  await db
    .update(conversations)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, id));
}

export async function getConversation(id: string): Promise<Conversation | null> {
  const db = getDb();
  const result = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);

  if (!result[0]) return null;

  return {
    ...result[0],
    createdAt: new Date(result[0].createdAt),
    updatedAt: result[0].updatedAt ? new Date(result[0].updatedAt) : null,
  };
}

export async function listConversations(
  limit = 20,
  offset = 0
): Promise<{ conversations: ConversationPreview[]; total: number }> {
  const db = getDb();

  const all = await db
    .select({
      id: conversations.id,
      question: conversations.question,
      answer: conversations.answer,
      status: conversations.status,
      toolCallsCount: conversations.toolCallsCount,
      createdAt: conversations.createdAt,
    })
    .from(conversations)
    .orderBy(desc(conversations.createdAt))
    .limit(limit)
    .offset(offset);

  const totalResult = await db.select().from(conversations);
  const total = totalResult.length;

  return {
    conversations: all.map((c) => ({
      id: c.id,
      question: c.question,
      answerPreview: c.answer ? c.answer.substring(0, 200) : null,
      status: c.status as Conversation["status"],
      toolCallsCount: c.toolCallsCount ?? 0,
      createdAt: new Date(c.createdAt),
    })),
    total,
  };
}

export async function deleteConversation(id: string): Promise<void> {
  const db = getDb();
  await db.delete(messages).where(eq(messages.conversationId, id));
  await db.delete(conversations).where(eq(conversations.id, id));
}

// ============ 消息相关查询 ============

export async function createMessage(
  id: string,
  conversationId: string,
  role: Message["role"],
  type: Message["type"],
  content: string,
  toolName?: string,
  toolInput?: Record<string, unknown>,
  toolOutput?: Record<string, unknown>
): Promise<Message> {
  const db = getDb();
  const now = new Date();

  await db.insert(messages).values({
    id,
    conversationId,
    role,
    type,
    content,
    toolName: toolName || null,
    toolInput: toolInput || null,
    toolOutput: toolOutput || null,
    createdAt: now,
  });

  return {
    id,
    conversationId,
    role,
    type,
    content,
    toolName: toolName || null,
    toolInput: toolInput || null,
    toolOutput: toolOutput || null,
    createdAt: now,
  };
}

export async function getMessages(conversationId: string): Promise<Message[]> {
  const db = getDb();
  const result = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.createdAt);

  return result.map((m) => ({
    ...m,
    createdAt: new Date(m.createdAt),
  }));
}

// ============ 缓存相关查询 ============

export async function getCache(key: string): Promise<Record<string, unknown> | null> {
  const db = getDb();
  const result = await db
    .select()
    .from(analysisCache)
    .where(eq(analysisCache.cacheKey, key))
    .limit(1);

  if (!result[0]) return null;
  return result[0].result as Record<string, unknown>;
}

export async function setCache(
  key: string,
  cacheType: string,
  cacheResult: Record<string, unknown>,
  inputHash?: string,
  timeRangeStart?: string,
  timeRangeEnd?: string
): Promise<void> {
  const db = getDb();
  const now = new Date();

  await db
    .insert(analysisCache)
    .values({
      cacheKey: key,
      cacheType,
      inputHash: inputHash || null,
      timeRangeStart: timeRangeStart || null,
      timeRangeEnd: timeRangeEnd || null,
      result: cacheResult,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: analysisCache.cacheKey,
      set: {
        result: cacheResult,
        createdAt: now,
      },
    });
}
