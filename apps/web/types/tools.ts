import type Database from "better-sqlite3";
import type { TimeRange, DataProfile, TimelineSegment } from "./activity";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, ParameterDefinition>;
    required: string[];
  };
}

export interface ParameterDefinition {
  type: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  items?: { type: string };
}

export interface ToolResult {
  success: boolean;
  data: Record<string, unknown>;
  error?: string;
}

export interface ToolContext {
  db: Database.Database;
  captureRoot: string;
  now?: Date;
  ranges: Map<string, TimeRange>;
  profiles: Map<string, DataProfile>;
  timelines: Map<string, TimelineSegment[]>;
}

export type ToolName =
  | "resolve_time_range"
  | "get_activity_profile"
  | "get_top_windows"
  | "get_timeline"
  | "search_topic"
  | "get_evidence"
  | "getBrowserContext"
  | "getDevContext"
  | "ocrScreenshots"
  | "deduplicateScreenshots"
  | "clusterTimeline"
  | "extractTextContext"
  | "identifyProject"
  | "detectOpenTasks"
  | "analyzeFocusTime"
  | "reconstructWorkSession"
  | "generateDailyReport"
  | "generateProjectProgress"
  | "generateBlogDraft"
  | "generateTaskReview";

export type ToolHandler = (args: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
