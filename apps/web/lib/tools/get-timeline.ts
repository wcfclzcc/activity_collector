import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalRange, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const getTimelineSchema: ToolDefinition = {
  name: "get_timeline",
  description: "合并窗口事件为活动时间线，可按关键词过滤。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      limit: { type: "integer", default: 80 },
      min_duration_seconds: { type: "integer", default: 10 },
      keywords: { type: "array", items: { type: "string" }, default: [] },
    },
    required: ["range_id"],
  },
};

export function getTimeline(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const limit = Math.min(Math.max(Number(args.limit) || 80, 1), 200);
  const minDuration = Math.min(Math.max(Number(args.min_duration_seconds) || 10, 1), 3600);
  const keywords = Array.isArray(args.keywords)
    ? args.keywords.map(String).filter((k) => k.trim())
    : [];

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const timeline = repository.buildTimeline(range, {
    minDurationSeconds: minDuration,
    topicKeywords: keywords,
    limit,
  });

  const timelineId = `timeline_${context.timelines.size + 1}`;
  context.timelines.set(timelineId, timeline);

  return {
    range_id: rangeId,
    timeline_id: timelineId,
    segments: timeline.map((seg) => ({
      start: formatLocalDateTime(seg.start),
      end: formatLocalDateTime(seg.end),
      time: formatLocalRange(seg.start, seg.end),
      timezone: LOCAL_TIME_ZONE,
      duration_seconds: seg.durationSeconds,
      process_name: seg.processName,
      window_title: seg.windowTitle,
      activity_type: seg.activityType,
      topic_hints: seg.topicHints,
      event_count: seg.eventCount,
    })),
  };
}
