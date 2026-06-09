import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalRange, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const searchTopicSchema: ToolDefinition = {
  name: "search_topic",
  description: "在活动时间线中搜索某个主题/事件的相关片段。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      topic: { type: "string" },
      limit: { type: "integer", default: 80 },
    },
    required: ["range_id", "topic"],
  },
};

export function searchTopic(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const topic = String(args.topic || "");
  const limit = Math.min(Math.max(Number(args.limit) || 80, 1), 200);

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords = topic.split(/\s+/).filter((k) => k.trim());
  const repository = new ActivityRepository(context.db);
  const timeline = repository.buildTimeline(range, {
    minDurationSeconds: 5,
    topicKeywords: keywords,
    limit,
  });

  const timelineId = `timeline_${context.timelines.size + 1}`;
  context.timelines.set(timelineId, timeline);

  return {
    range_id: rangeId,
    timeline_id: timelineId,
    topic,
    keywords,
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
