import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";

export const identifyProjectSchema: ToolDefinition = {
  name: "identifyProject",
  description: "判断活动属于哪个项目，按优先级匹配：用户别名 > 文件路径 > 窗口标题/URL > 应用名。",
  parameters: {
    type: "object",
    properties: {
      segment_ids: { type: "array", items: { type: "string" } },
      range_id: { type: "string" },
      hints: { type: "array", items: { type: "string" }, description: "用户提示" },
    },
    required: [],
  },
};

export function identifyProject(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const rangeId = args.range_id ? String(args.range_id) : null;
  const hints = Array.isArray(args.hints) ? args.hints.map(String) : [];

  let segments: Array<{ processName: string; windowTitle: string }> = [];

  if (rangeId) {
    const range = context.ranges.get(rangeId);
    if (range) {
      const repository = new ActivityRepository(context.db);
      const timeline = repository.buildTimeline(range, { limit: 50 });
      segments = timeline.map((s) => ({ processName: s.processName, windowTitle: s.windowTitle }));
    }
  }

  const results = segments.map((seg, i) => {
    const projectName = inferProject(seg.processName, seg.windowTitle, hints);
    return {
      segment_id: `seg_${i}`,
      project_name: projectName,
      confidence: projectName ? 0.8 : 0.0,
      reasons: projectName ? [`窗口标题: ${seg.windowTitle.substring(0, 50)}`] : [],
    };
  });

  return { projects: results };
}

function inferProject(processName: string, windowTitle: string, hints: string[]): string | null {
  const combined = `${processName} ${windowTitle}`.toLowerCase();

  for (const hint of hints) {
    if (combined.includes(hint.toLowerCase())) {
      return hint;
    }
  }

  const patterns = [
    /(?:项目|工程|repo)[：:]\s*(\S+)/i,
    /[-–—]\s*(\S+)\s*[-–—]/,
    /\\(\w+)\\/,
  ];

  for (const pattern of patterns) {
    const match = windowTitle.match(pattern);
    if (match) return match[1];
  }

  return null;
}
