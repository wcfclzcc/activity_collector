import { ActivityRepository } from "@/lib/repository";
import { formatLocalRange } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const generateDailyReportSchema: ToolDefinition = {
  name: "generateDailyReport",
  description: "生成包含主要工作、时间分布、关键产出、未完成事项的日报。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      style: {
        type: "string",
        enum: ["brief", "detailed", "work_report", "personal_review"],
        default: "detailed",
      },
      include_evidence: { type: "boolean", default: true },
      include_open_tasks: { type: "boolean", default: true },
      include_time_stats: { type: "boolean", default: true },
    },
    required: ["range_id"],
  },
};

export function generateDailyReport(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const _style = String(args.style || "detailed");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, { limit: 5000 });
  const profile = repository.profile(range);

  const appStats = new Map<string, number>();
  for (const seg of segments) {
    const current = appStats.get(seg.processName) || 0;
    appStats.set(seg.processName, current + seg.durationSeconds);
  }

  const topApps = Array.from(appStats.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([app, seconds]) => ({
      app,
      minutes: Math.round(seconds / 60),
      percentage: Math.round(
        (seconds / segments.reduce((sum, s) => sum + s.durationSeconds, 0)) * 100,
      ),
    }));

  const mainActivities = segments
    .filter((s) => s.durationSeconds > 60)
    .slice(0, 10)
    .map((s) => ({
      time: formatLocalRange(s.start, s.end),
      activity: s.windowTitle.substring(0, 80),
      app: s.processName,
      duration_minutes: Math.round(s.durationSeconds / 60),
    }));

  return {
    range_id: rangeId,
    report: {
      date: range.label,
      summary: `共 ${profile.rawEvents} 条事件，${segments.length} 个活动片段`,
      main_activities: mainActivities,
      outputs: [],
      open_tasks: [],
      time_stats: {
        total_minutes: Math.round(segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60),
        top_apps: topApps,
      },
    },
  };
}
