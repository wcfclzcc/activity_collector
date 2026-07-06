import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalRange, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { TimelineSegment } from "@/types/activity";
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

  const totalActiveMinutes = Math.round(calculateMergedActiveSeconds(segments) / 60);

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
    focus_blocks: focusBlocks(segments),
    context_switch_count: contextSwitchCount,
    top_apps: topApps,
    distractions: distractions.slice(0, 5),
  };
}

export function calculateMergedActiveSeconds(
  segments: Array<Pick<TimelineSegment, "start" | "end">>,
) {
  const intervals = segments
    .map((segment) => ({
      start: segment.start.getTime(),
      end: segment.end.getTime(),
    }))
    .filter((interval) => Number.isFinite(interval.start) && interval.end > interval.start)
    .sort((a, b) => a.start - b.start);

  let totalMs = 0;
  let currentStart: number | null = null;
  let currentEnd: number | null = null;

  for (const interval of intervals) {
    if (currentStart === null || currentEnd === null) {
      currentStart = interval.start;
      currentEnd = interval.end;
      continue;
    }
    if (interval.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, interval.end);
      continue;
    }
    totalMs += currentEnd - currentStart;
    currentStart = interval.start;
    currentEnd = interval.end;
  }

  if (currentStart !== null && currentEnd !== null) {
    totalMs += currentEnd - currentStart;
  }

  return Math.round(totalMs / 1000);
}

function focusBlocks(segments: TimelineSegment[]) {
  return segments
    .filter(
      (segment) =>
        segment.durationSeconds >= 25 * 60 &&
        ["coding", "writing", "research"].includes(segment.activityType),
    )
    .slice(0, 10)
    .map((segment) => ({
      start: formatLocalDateTime(segment.start),
      end: formatLocalDateTime(segment.end),
      time: formatLocalRange(segment.start, segment.end),
      timezone: LOCAL_TIME_ZONE,
      duration_minutes: Math.round(segment.durationSeconds / 60),
      process_name: segment.processName,
      activity_type: segment.activityType,
    }));
}
