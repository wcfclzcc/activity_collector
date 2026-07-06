import type Database from "better-sqlite3";
import type { DataProfile, TimelineSegment, TimeRange } from "./activity";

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
  permissions: AnalysisPermissions;
  now?: Date;
  ranges: Map<string, TimeRange>;
  profiles: Map<string, DataProfile>;
  timelines: Map<string, TimelineSegment[]>;
}

export interface AnalysisPermissions {
  ocr: {
    enabled: boolean;
    allowSensitiveApps: boolean;
    deniedAppPatterns: string[];
  };
  tools: {
    screenshotEvidence: boolean;
    browserContext: boolean;
    devContext: boolean;
    interactionText: boolean;
  };
}

export type ToolName =
  | "resolve_time_range"
  | "getProjectMemory"
  | "getTaskMemory"
  | "getDailyMemory"
  | "searchMemoryEvidence"
  | "applyUserCorrection"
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

export type ToolHandler = (
  args: Record<string, unknown>,
) => Promise<Record<string, unknown>> | Record<string, unknown>;
