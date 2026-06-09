import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, formatLocalRange, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const clusterTimelineSchema: ToolDefinition = {
  name: "clusterTimeline",
  description: "按上下文把时间线聚合成活动片段，支持不同目的的切片策略。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      purpose: {
        type: "string",
        enum: [
          "daily_report",
          "project_progress",
          "blog_material",
          "task_detection",
          "time_review",
        ],
      },
      query: { type: "string", default: "" },
      min_segment_minutes: { type: "integer" },
      max_segment_minutes: { type: "integer" },
    },
    required: ["range_id", "purpose"],
  },
};

export function clusterTimeline(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const purpose = String(args.purpose || "");
  const query = String(args.query || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords = query ? query.split(/\s+/).filter(Boolean) : [];
  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, {
    minDurationSeconds: 10,
    topicKeywords: keywords,
    limit: 5000,
  });

  const clustered = segments.map((seg, i) => ({
    id: `seg_${i}`,
    start: formatLocalDateTime(seg.start),
    end: formatLocalDateTime(seg.end),
    time: formatLocalRange(seg.start, seg.end),
    timezone: LOCAL_TIME_ZONE,
    duration_minutes: Math.round(seg.durationSeconds / 60),
    app_names: [seg.processName],
    window_titles: [seg.windowTitle],
    inferred_topic: seg.topicHints.join(", ") || "",
    inferred_project: null,
    activity_type: seg.activityType,
    confidence: 0.7,
    evidence_ids: [],
  }));

  return { range_id: rangeId, purpose, segments: clustered };
}
