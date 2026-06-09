import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const detectOpenTasksSchema: ToolDefinition = {
  name: "detectOpenTasks",
  description: "从窗口标题和键盘文本中检测待办事项，识别'明天处理''TODO'等表达。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      project: { type: "string" },
      sources: { type: "array", items: { type: "string" } },
    },
    required: ["range_id"],
  },
};

const TASK_PATTERNS = [
  /TODO[：:]\s*(.+)/i,
  /FIXME[：:]\s*(.+)/i,
  /待(办|确认|处理|完成)[：:]\s*(.+)/i,
  /明天(处理|修复|完成|确认)[：:]?\s*(.*)/i,
  /稍后(处理|修复|完成|确认)[：:]?\s*(.*)/i,
  /BUG[：:]\s*(.+)/i,
];

export function detectOpenTasks(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const windows = repository.aggregateWindows(range, 5000);
  const tasks: Array<{
    task: string;
    text: string;
    project: string | null;
    source: string;
    timestamp: string;
    is_done: boolean;
    confidence: number;
    context: string;
  }> = [];

  for (const w of windows) {
    for (const pattern of TASK_PATTERNS) {
      const match = w.windowTitle.match(pattern);
      if (match) {
        const task = match[1] || match[2] || match[0];
        tasks.push({
          task,
          text: match[0],
          project: null,
          source: "window_title",
          timestamp: formatLocalDateTime(w.firstSeen),
          is_done: false,
          confidence: 0.7,
          context: w.windowTitle.substring(0, 100),
        });
      }
    }
  }

  return { range_id: rangeId, tasks };
}
