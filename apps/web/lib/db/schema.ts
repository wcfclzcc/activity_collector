import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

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

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  classificationStatus: text("classification_status", {
    enum: ["auto", "confirmed", "rejected"],
  })
    .default("auto")
    .notNull(),
  confidence: real("confidence").default(0).notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
  lastSeenAt: text("last_seen_at"),
});

export const entityAliases = sqliteTable("entity_aliases", {
  id: text("id").primaryKey(),
  entityType: text("entity_type", { enum: ["project", "task"] }).notNull(),
  entityId: text("entity_id").notNull(),
  alias: text("alias").notNull(),
  source: text("source").notNull(),
  classificationStatus: text("classification_status", {
    enum: ["auto", "confirmed", "rejected"],
  })
    .default("auto")
    .notNull(),
  confidence: real("confidence").default(0).notNull(),
  metadataJson: text("metadata_json"),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  title: text("title").notNull(),
  status: text("status", {
    enum: ["discovered", "in_progress", "blocked", "done"],
  })
    .default("discovered")
    .notNull(),
  classificationStatus: text("classification_status", {
    enum: ["auto", "confirmed", "rejected"],
  })
    .default("auto")
    .notNull(),
  confidence: real("confidence").default(0).notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
  lastSeenAt: text("last_seen_at"),
});

export const dailySummaries = sqliteTable("daily_summaries", {
  id: text("id").primaryKey(),
  date: text("date").notNull().unique(),
  summary: text("summary").notNull(),
  activityStart: text("activity_start").notNull(),
  activityEnd: text("activity_end").notNull(),
  rawEventsCount: integer("raw_events_count").notNull(),
  interactionEventsCount: integer("interaction_events_count").notNull(),
  framesCount: integer("frames_count").notNull(),
  model: text("model").notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
});

export const projectMemory = sqliteTable("project_memory", {
  projectId: text("project_id")
    .primaryKey()
    .references(() => projects.id),
  summary: text("summary").notNull(),
  status: text("status").notNull(),
  lastUpdateDate: text("last_update_date").notNull(),
  updatedAt: text("updated_at").default("datetime('now')").notNull(),
});

export const projectAnnotations = sqliteTable("project_annotations", {
  projectId: text("project_id")
    .primaryKey()
    .references(() => projects.id),
  displayName: text("display_name"),
  status: text("status"),
  summary: text("summary"),
  aliasesJson: text("aliases_json").default("[]").notNull(),
  correctionNote: text("correction_note").notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at").default("datetime('now')").notNull(),
});

export const taskMemory = sqliteTable("task_memory", {
  taskId: text("task_id")
    .primaryKey()
    .references(() => tasks.id),
  summary: text("summary").notNull(),
  status: text("status", {
    enum: ["discovered", "in_progress", "blocked", "done"],
  }).notNull(),
  lastUpdateDate: text("last_update_date").notNull(),
  updatedAt: text("updated_at").default("datetime('now')").notNull(),
});

export const projectUpdates = sqliteTable("project_updates", {
  id: text("id").primaryKey(),
  dailySummaryId: text("daily_summary_id")
    .notNull()
    .references(() => dailySummaries.id),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  date: text("date").notNull(),
  summary: text("summary").notNull(),
  progress: text("progress").notNull(),
  implementationPointsJson: text("implementation_points_json").notNull(),
  blockersJson: text("blockers_json").notNull(),
  classificationStatus: text("classification_status", {
    enum: ["auto", "confirmed", "rejected"],
  })
    .default("auto")
    .notNull(),
  confidence: real("confidence").default(0).notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
  updatedAt: text("updated_at"),
});

export const taskUpdates = sqliteTable("task_updates", {
  id: text("id").primaryKey(),
  dailySummaryId: text("daily_summary_id")
    .notNull()
    .references(() => dailySummaries.id),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  date: text("date").notNull(),
  status: text("status", {
    enum: ["discovered", "in_progress", "blocked", "done"],
  }).notNull(),
  summary: text("summary").notNull(),
  classificationStatus: text("classification_status", {
    enum: ["auto", "confirmed", "rejected"],
  })
    .default("auto")
    .notNull(),
  confidence: real("confidence").default(0).notNull(),
  createdAt: text("created_at").default("datetime('now')").notNull(),
});

export const memoryEvidenceRefs = sqliteTable("memory_evidence_refs", {
  id: text("id").primaryKey(),
  memoryType: text("memory_type", {
    enum: ["daily_summary", "project_update", "task_update", "project", "task", "alias"],
  }).notNull(),
  memoryId: text("memory_id").notNull(),
  sourceTable: text("source_table").notNull(),
  sourceId: text("source_id").notNull(),
  timestamp: text("timestamp").notNull(),
  title: text("title").notNull(),
  contentPreview: text("content_preview").notNull(),
  metadataJson: text("metadata_json"),
  createdAt: text("created_at").default("datetime('now')").notNull(),
});

export const memoryRuns = sqliteTable("memory_runs", {
  id: text("id").primaryKey(),
  runType: text("run_type").notNull(),
  date: text("date").notNull(),
  status: text("status", { enum: ["running", "succeeded", "failed"] }).notNull(),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
  error: text("error"),
  statsJson: text("stats_json"),
});
