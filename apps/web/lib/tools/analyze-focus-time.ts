import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalRange, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const analyzeFocusTimeSchema: ToolDefinition = {
  name: "analyzeFocusTime",
  description: "分析专注时间块、上下文切换次数和可能的分心时段。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      group_by: {
        type: "string",
        enum: ["app", "project", "domain", "activity_type"],
        default: "app",
      },
    },
    required: ["range_id"],
  },
};

export function analyzeFocusTime(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const groupBy = String(args.group_by || "app");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, { limit: 5000 });

  const totalActiveMinutes = Math.round(
    segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60,
  );

  let contextSwitchCount = 0;
  for (let i = 1; i < segments.length; i++) {
    if (segments[i].processName !== segments[i - 1].processName) {
      contextSwitchCount++;
    }
  }

  const appStats = new Map<string, number>();
  for (const seg of segments) {
    const current = appStats.get(seg.processName) || 0;
    appStats.set(seg.processName, current + seg.durationSeconds);
  }

  const topApps = Array.from(appStats.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([app, seconds]) => ({ app_name: app, minutes: Math.round(seconds / 60) }));

  const distractions: Array<{
    start: string;
    end: string;
    time: string;
    timezone: string;
    reason: string;
  }> = [];
  const WINDOW_SIZE = 5;
  for (let i = 0; i < segments.length - WINDOW_SIZE; i++) {
    const window = segments.slice(i, i + WINDOW_SIZE);
    const uniqueApps = new Set(window.map((s) => s.processName));
    if (uniqueApps.size >= 4) {
      distractions.push({
        start: formatLocalDateTime(window[0].start),
        end: formatLocalDateTime(window[WINDOW_SIZE - 1].end),
        time: formatLocalRange(window[0].start, window[WINDOW_SIZE - 1].end),
        timezone: LOCAL_TIME_ZONE,
        reason: `${WINDOW_SIZE}分钟内切换了${uniqueApps.size}个应用`,
      });
    }
  }

  return {
    range_id: rangeId,
    group_by: groupBy,
    total_minutes: totalActiveMinutes,
    total_active_minutes: totalActiveMinutes,
    total_segments: segments.length,
    segments: segments.slice(0, 20).map((s) => ({
      start: formatLocalDateTime(s.start),
      end: formatLocalDateTime(s.end),
      time: formatLocalRange(s.start, s.end),
      timezone: LOCAL_TIME_ZONE,
      duration_seconds: s.durationSeconds,
      process_name: s.processName,
      activity_type: s.activityType,
    })),
    focus_blocks: [],
    context_switch_count: contextSwitchCount,
    top_apps: topApps,
    distractions: distractions.slice(0, 5),
  };
}
