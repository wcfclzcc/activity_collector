import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";

export const getTopWindowsSchema: ToolDefinition = {
  name: "get_top_windows",
  description: "按停留时间和交互强度获取高权重窗口。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      limit: { type: "integer", default: 20 },
    },
    required: ["range_id"],
  },
};

export function getTopWindows(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 60);
  const range = context.ranges.get(rangeId);

  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const windows = repository.aggregateWindows(range, limit);

  return {
    range_id: rangeId,
    windows: windows.map((w) => ({
      process_name: w.processName,
      window_title: w.windowTitle,
      first_seen: w.firstSeen.toISOString(),
      last_seen: w.lastSeen.toISOString(),
      duration_seconds: w.durationSeconds,
      event_count: w.eventCount,
    })),
  };
}
