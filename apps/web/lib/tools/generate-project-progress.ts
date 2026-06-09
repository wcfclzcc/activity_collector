import { ActivityRepository } from "@/lib/repository";
import { formatLocalRange } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const generateProjectProgressSchema: ToolDefinition = {
  name: "generateProjectProgress",
  description: "生成项目进度报告，兼容 project 或 project_keywords 参数。",
  parameters: {
    type: "object",
    properties: {
      project: { type: "string" },
      project_keywords: { type: "array", items: { type: "string" } },
      range_id: { type: "string" },
      include_evidence: { type: "boolean", default: true },
      include_open_tasks: { type: "boolean", default: true },
    },
    required: ["range_id"],
  },
};

export function generateProjectProgress(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const projectKeywords = Array.isArray(args.project_keywords)
    ? args.project_keywords.map(String).filter(Boolean)
    : [];
  const project = String(args.project || projectKeywords.join(" ") || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords =
    projectKeywords.length > 0 ? projectKeywords : project.split(/\s+/).filter(Boolean);
  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, {
    topicKeywords: keywords,
    limit: 5000,
  });

  const totalMinutes = Math.round(segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60);

  return {
    range_id: rangeId,
    project_keywords: keywords,
    matching_segments: segments.length,
    total_minutes: totalMinutes,
    segments: segments.slice(0, 20).map((s) => ({
      time: formatLocalRange(s.start, s.end),
      activity: s.windowTitle.substring(0, 80),
      app: s.processName,
      duration_minutes: Math.round(s.durationSeconds / 60),
    })),
    report: {
      project,
      time_range: range.label,
      progress_summary: `共 ${segments.length} 个相关活动，耗时 ${totalMinutes} 分钟`,
      completed_work: segments.slice(0, 10).map((s) => s.windowTitle.substring(0, 80)),
      key_decisions: [],
      open_tasks: [],
      risks: [],
    },
  };
}
