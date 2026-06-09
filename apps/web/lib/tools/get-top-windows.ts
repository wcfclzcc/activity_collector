import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const getTopWindowsSchema: ToolDefinition = {
  name: "get_top_windows",
  description: "获取时间范围内最活跃的窗口应用。",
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
  args: Record<string, unknown>,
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
      processName: w.processName,
      window_title: w.windowTitle,
      windowTitle: w.windowTitle,
      first_seen: formatLocalDateTime(w.firstSeen),
      firstSeen: formatLocalDateTime(w.firstSeen),
      last_seen: formatLocalDateTime(w.lastSeen),
      lastSeen: formatLocalDateTime(w.lastSeen),
      timezone: LOCAL_TIME_ZONE,
      duration_seconds: w.durationSeconds,
      durationSeconds: w.durationSeconds,
      event_count: w.eventCount,
      eventCount: w.eventCount,
      keyboardEvents: w.keyboardEvents,
      mouseEvents: w.mouseEvents,
    })),
  };
}
