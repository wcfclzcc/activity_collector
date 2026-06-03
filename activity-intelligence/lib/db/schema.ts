import { pgTable, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

// 对话表
export const conversations = pgTable("conversations", {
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
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at"),
});

// 消息表
export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id),
  role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
  type: text("type", {
    enum: ["thinking", "tool_call", "tool_result", "answer"],
  }).notNull(),
  content: text("content").notNull(),
  toolName: text("tool_name"),
  toolInput: jsonb("tool_input"),
  toolOutput: jsonb("tool_output"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 分析缓存表
export const analysisCache = pgTable("analysis_cache", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  cacheKey: text("cache_key").unique().notNull(),
  cacheType: text("cache_type").notNull(),
  inputHash: text("input_hash"),
  timeRangeStart: text("time_range_start"),
  timeRangeEnd: text("time_range_end"),
  queryConditions: jsonb("query_conditions"),
  result: jsonb("result").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  version: text("version").default("1.0"),
});
