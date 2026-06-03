import type { ToolDefinition, ToolContext } from "@/types/tools";
import { parseTimeRange } from "@/lib/time-parser";
import { ActivityRepository } from "@/lib/repository";

export const resolveTimeRangeSchema: ToolDefinition = {
  name: "resolve_time_range",
  description: "解析用户问题中的时间范围，例如今天、昨天、5-18、最近几天。必须先调用。",
  parameters: {
    type: "object",
    properties: {
      question: { type: "string", description: "用户原始问题" },
      default_recent_days: {
        type: "integer",
        description: "未明确日期时默认最近几天",
        default: 7,
      },
    },
    required: ["question"],
  },
};

export function resolveTimeRange(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const question = String(args.question || "");
  const defaultRecentDays = Number(args.default_recent_days) || 7;

  const parsed = parseTimeRange(question, context.now, defaultRecentDays);
  const repository = new ActivityRepository(context.db);

  const profile = repository.profile(parsed.timeRange);
  const rangeId = `range_${context.ranges.size + 1}`;

  context.ranges.set(rangeId, parsed.timeRange);
  context.profiles.set(rangeId, profile);

  return {
    range_id: rangeId,
    explicit: parsed.explicit,
    requested_range: {
      start: parsed.timeRange.start.toISOString(),
      end: parsed.timeRange.end.toISOString(),
      label: parsed.timeRange.label,
    },
    profile: {
      date_label: profile.dateLabel,
      start: profile.start?.toISOString() || null,
      end: profile.end?.toISOString() || null,
      raw_events: profile.rawEvents,
      interaction_events: profile.interactionEvents,
      frames: profile.frames,
    },
  };
}
