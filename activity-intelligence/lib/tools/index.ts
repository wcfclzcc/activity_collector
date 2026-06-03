import type { ToolDefinition, ToolHandler, ToolContext } from "@/types/tools";
import { resolveTimeRange, resolveTimeRangeSchema } from "./resolve-time-range";
import { getActivityProfile, getActivityProfileSchema } from "./get-activity-profile";
import { getTopWindows, getTopWindowsSchema } from "./get-top-windows";
import { getTimeline, getTimelineSchema } from "./get-timeline";
import { searchTopic, searchTopicSchema } from "./search-topic";
import { getEvidence, getEvidenceSchema } from "./get-evidence";
import { getBrowserContext, getBrowserContextSchema } from "./get-browser-context";
import { getDevContext, getDevContextSchema } from "./get-dev-context";
import { ocrScreenshots, ocrScreenshotsSchema } from "./ocr-screenshots";
import { deduplicateScreenshots, deduplicateScreenshotsSchema } from "./deduplicate-screenshots";
import { clusterTimeline, clusterTimelineSchema } from "./cluster-timeline";
import { extractTextContext, extractTextContextSchema } from "./extract-text-context";
import { identifyProject, identifyProjectSchema } from "./identify-project";
import { detectOpenTasks, detectOpenTasksSchema } from "./detect-open-tasks";
import { analyzeFocusTime, analyzeFocusTimeSchema } from "./analyze-focus-time";
import { reconstructWorkSession, reconstructWorkSessionSchema } from "./reconstruct-work-session";
import { generateDailyReport, generateDailyReportSchema } from "./generate-daily-report";
import { generateProjectProgress, generateProjectProgressSchema } from "./generate-project-progress";
import { generateBlogDraft, generateBlogDraftSchema } from "./generate-blog-draft";
import { generateTaskReview, generateTaskReviewSchema } from "./generate-task-review";

export function createTools(context: ToolContext): {
  tools: Record<string, ToolDefinition>;
  handlers: Record<string, ToolHandler>;
} {
  // 核心工具集（减少工具数量避免 502 错误）
  const tools: Record<string, ToolDefinition> = {
    resolve_time_range: resolveTimeRangeSchema,
    get_timeline: getTimelineSchema,
    get_top_windows: getTopWindowsSchema,
    get_evidence: getEvidenceSchema,
    generateDailyReport: generateDailyReportSchema,
    generateProjectProgress: generateProjectProgressSchema,
    generateTaskReview: generateTaskReviewSchema,
  };

  const handlers: Record<string, ToolHandler> = {
    resolve_time_range: (args) => resolveTimeRange(context, args),
    get_timeline: (args) => getTimeline(context, args),
    get_top_windows: (args) => getTopWindows(context, args),
    get_evidence: (args) => getEvidence(context, args),
    generateDailyReport: (args) => generateDailyReport(context, args),
    generateProjectProgress: (args) => generateProjectProgress(context, args),
    generateTaskReview: (args) => generateTaskReview(context, args),
  };

  return { tools, handlers };
}

export function getToolSchemas(tools: Record<string, ToolDefinition>) {
  return Object.entries(tools).map(([name, def]) => ({
    type: "function" as const,
    function: {
      name,
      description: def.description,
      parameters: def.parameters,
    },
  }));
}
