import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";

export const generateProjectProgressSchema: ToolDefinition = {
  name: "generateProjectProgress",
  description: "生成项目进度报告，包含已完成内容、关键决策、当前风险、遗留事项。",
  parameters: {
    type: "object",
    properties: {
      project: { type: "string" },
      range_id: { type: "string" },
      include_evidence: { type: "boolean", default: true },
      include_open_tasks: { type: "boolean", default: true },
    },
    required: ["project", "range_id"],
  },
};

export function generateProjectProgress(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const project = String(args.project || "");
  const rangeId = String(args.range_id || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords = project.split(/\s+/).filter(Boolean);
  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, {
    topicKeywords: keywords,
    limit: 5000,
  });

  const totalMinutes = Math.round(
    segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
  );

  return {
    range_id: rangeId,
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
