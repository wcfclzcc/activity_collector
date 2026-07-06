import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { assertToolPermission } from "./permissions";

export const extractTextContextSchema: ToolDefinition = {
  name: "extractTextContext",
  description: "从多种来源提取文本上下文。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      sources: { type: "array", items: { type: "string" }, default: ["window_title"] },
      query: { type: "string", default: "" },
      limit: { type: "integer", default: 100 },
    },
    required: ["range_id"],
  },
};

export function extractTextContext(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  assertToolPermission(context, "interactionText", "extractTextContext");
  const rangeId = String(args.range_id || "");
  const sources = Array.isArray(args.sources) ? args.sources.map(String) : ["window_title"];
  const query = String(args.query || "").toLowerCase();
  const limit = Math.min(Math.max(Number(args.limit) || 100, 1), 500);

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const results: Array<{
    source: string;
    timestamp: string;
    text: string;
    related_event_id: string | null;
    related_screenshot_id: string | null;
  }> = [];

  if (sources.includes("window_title")) {
    const windows = repository.aggregateWindows(range, limit);
    for (const w of windows) {
      if (query && !w.windowTitle.toLowerCase().includes(query)) continue;
      results.push({
        source: "window_title",
        timestamp: formatLocalDateTime(w.firstSeen),
        text: w.windowTitle,
        related_event_id: null,
        related_screenshot_id: null,
      });
    }
  }

  return { range_id: rangeId, sources, text_context: results.slice(0, limit) };
}
