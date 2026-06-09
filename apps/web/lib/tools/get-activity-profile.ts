import type { ToolDefinition, ToolContext } from "@/types/tools";
import {
  LOCAL_TIME_ZONE,
  maybeFormatLocalDateTime,
} from "@/lib/time-format";

export const getActivityProfileSchema: ToolDefinition = {
  name: "get_activity_profile",
  description: "获取时间范围内的数据覆盖和数量概览。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string", description: "resolve_time_range 返回的 range_id" },
    },
    required: ["range_id"],
  },
};

export function getActivityProfile(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const profile = context.profiles.get(rangeId);

  if (!profile) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  return {
    range_id: rangeId,
    profile: {
      date_label: profile.dateLabel,
      data_coverage: {
        start: maybeFormatLocalDateTime(profile.start),
        end: maybeFormatLocalDateTime(profile.end),
        timezone: LOCAL_TIME_ZONE,
      },
      raw_events: profile.rawEvents,
      interaction_events: profile.interactionEvents,
      frames: profile.frames,
    },
  };
}
