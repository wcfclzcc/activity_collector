import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// 对话表
export const conversations = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  question: text("question").notNull(),
  answer: text("answer"),
  intent: text("intent"),
  timeRangeStart: text("time_range_start"),
  timeRangeEnd: text("time_range_end"),
  toolCallsCount: integer("tool_calls_count").default(0),
  status: text("status", { enum: ["pending", "completed", "failed"] })
    .default("pending")
    .notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
});

// 消息表
export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id),
  role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
  type: text("type", {
    enum: [
      "thinking",
      "planning",
      "plan",
      "plan_step",
      "tool_call",
      "tool_result",
      "synthesis",
      "verification",
      "answer",
    ],
  }).notNull(),
  content: text("content").notNull(),
  toolName: text("tool_name"),
  toolInput: text("tool_input"), // JSON 字符串
  toolOutput: text("tool_output"), // JSON 字符串
  createdAt: text("created_at").default("datetime('now')").notNull(),
});

// 分析缓存表
export const analysisCache = sqliteTable("analysis_cache", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cacheKey: text("cache_key").unique().notNull(),
  cacheType: text("cache_type").notNull(),
  inputHash: text("input_hash"),
  timeRangeStart: text("time_range_start"),
  timeRangeEnd: text("time_range_end"),
  queryConditions: text("query_conditions"), // JSON 字符串
  result: text("result").notNull(), // JSON 字符串
  createdAt: text("created_at").default("datetime('now')").notNull(),
  version: text("version").default("1.0"),
});
