import type { JSONSchema7 } from "ai";
import { jsonSchema, tool } from "ai";
import type { ToolContext, ToolDefinition, ToolHandler } from "@/types/tools";
import { analyzeFocusTime, analyzeFocusTimeSchema } from "./analyze-focus-time";
import { applyUserCorrection, applyUserCorrectionSchema } from "./apply-user-correction";
import { clusterTimeline, clusterTimelineSchema } from "./cluster-timeline";
import { deduplicateScreenshots, deduplicateScreenshotsSchema } from "./deduplicate-screenshots";
import { detectOpenTasks, detectOpenTasksSchema } from "./detect-open-tasks";
import { extractTextContext, extractTextContextSchema } from "./extract-text-context";
import { generateBlogDraft, generateBlogDraftSchema } from "./generate-blog-draft";
import { generateDailyReport, generateDailyReportSchema } from "./generate-daily-report";
import {
  generateProjectProgress,
  generateProjectProgressSchema,
} from "./generate-project-progress";
import { generateTaskReview, generateTaskReviewSchema } from "./generate-task-review";
import { getActivityProfile, getActivityProfileSchema } from "./get-activity-profile";
import { getBrowserContext, getBrowserContextSchema } from "./get-browser-context";
import { getDailyMemory, getDailyMemorySchema } from "./get-daily-memory";
import { getDevContext, getDevContextSchema } from "./get-dev-context";
import { getEvidence, getEvidenceSchema } from "./get-evidence";
import { getProjectMemory, getProjectMemorySchema } from "./get-project-memory";
import { getTaskMemory, getTaskMemorySchema } from "./get-task-memory";
import { getTimeline, getTimelineSchema } from "./get-timeline";
import { getTopWindows, getTopWindowsSchema } from "./get-top-windows";
import { identifyProject, identifyProjectSchema } from "./identify-project";
import { ocrScreenshots, ocrScreenshotsSchema } from "./ocr-screenshots";
import { reconstructWorkSession, reconstructWorkSessionSchema } from "./reconstruct-work-session";
import { resolveTimeRange, resolveTimeRangeSchema } from "./resolve-time-range";
import { searchMemoryEvidence, searchMemoryEvidenceSchema } from "./search-memory-evidence";
import { searchTopic, searchTopicSchema } from "./search-topic";

type ModuleToolHandler = (
  context: ToolContext,
  args: Record<string, unknown>,
) => Promise<Record<string, unknown>> | Record<string, unknown>;

const TOOL_MODULES: Array<{
  schema: ToolDefinition;
  handler: ModuleToolHandler;
}> = [
  { schema: resolveTimeRangeSchema, handler: resolveTimeRange },
  { schema: getProjectMemorySchema, handler: getProjectMemory },
  { schema: getTaskMemorySchema, handler: getTaskMemory },
  { schema: getDailyMemorySchema, handler: getDailyMemory },
  { schema: searchMemoryEvidenceSchema, handler: searchMemoryEvidence },
  { schema: applyUserCorrectionSchema, handler: applyUserCorrection },
  { schema: getActivityProfileSchema, handler: getActivityProfile },
  { schema: getTimelineSchema, handler: getTimeline },
  { schema: getTopWindowsSchema, handler: getTopWindows },
  { schema: searchTopicSchema, handler: searchTopic },
  { schema: getEvidenceSchema, handler: getEvidence },
  { schema: getBrowserContextSchema, handler: getBrowserContext },
  { schema: getDevContextSchema, handler: getDevContext },
  { schema: ocrScreenshotsSchema, handler: ocrScreenshots },
  { schema: deduplicateScreenshotsSchema, handler: deduplicateScreenshots },
  { schema: clusterTimelineSchema, handler: clusterTimeline },
  { schema: extractTextContextSchema, handler: extractTextContext },
  { schema: identifyProjectSchema, handler: identifyProject },
  { schema: detectOpenTasksSchema, handler: detectOpenTasks },
  { schema: analyzeFocusTimeSchema, handler: analyzeFocusTime },
  { schema: reconstructWorkSessionSchema, handler: reconstructWorkSession },
  { schema: generateDailyReportSchema, handler: generateDailyReport },
  { schema: generateProjectProgressSchema, handler: generateProjectProgress },
  { schema: generateBlogDraftSchema, handler: generateBlogDraft },
  { schema: generateTaskReviewSchema, handler: generateTaskReview },
];

export function createTools(context: ToolContext): {
  tools: Record<string, ToolDefinition>;
  handlers: Record<string, ToolHandler>;
} {
  const tools: Record<string, ToolDefinition> = {};
  const handlers: Record<string, ToolHandler> = {};

  for (const { schema, handler } of TOOL_MODULES) {
    tools[schema.name] = schema;
    handlers[schema.name] = (args) => handler(context, args);
  }

  return { tools, handlers };
}

export function createAiSdkTools(context: ToolContext) {
  const { tools, handlers } = createTools(context);

  return Object.fromEntries(
    Object.entries(tools).map(([name, def]) => [
      name,
      tool({
        description: def.description,
        inputSchema: jsonSchema<Record<string, unknown>>(def.parameters as JSONSchema7),
        execute: async (input) => handlers[name](input),
      }),
    ]),
  );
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
