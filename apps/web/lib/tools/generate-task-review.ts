import { ActivityRepository } from "@/lib/repository";
import { formatLocalRange } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const generateTaskReviewSchema: ToolDefinition = {
  name: "generateTaskReview",
  description: "生成任务回顾报告，识别未完成的任务。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      project: { type: "string" },
    },
    required: ["range_id"],
  },
};

const TASK_PATTERNS = [
  /TODO[：:]\s*(.+)/i,
  /FIXME[：:]\s*(.+)/i,
  /待(办|确认|处理|完成)[：:]\s*(.+)/i,
  /明天(处理|修复|完成|确认)[：:]?\s*(.*)/i,
];

export function generateTaskReview(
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
  const segments = repository.buildTimeline(range, { limit: 5000 });

  const openTasks: string[] = [];
  const possiblyCompleted: string[] = [];
  const uncertain: string[] = [];

  for (const w of windows) {
    for (const pattern of TASK_PATTERNS) {
      const match = w.windowTitle.match(pattern);
      if (match) {
        const task = match[1] || match[2] || match[0];
        const occurrences = windows.filter((ww) => ww.windowTitle === w.windowTitle).length;

        if (occurrences > 2) {
          possiblyCompleted.push(task);
        } else {
          openTasks.push(task);
        }
      }
    }
  }

  return {
    range_id: rangeId,
    total_segments: segments.length,
    segments: segments.slice(0, 30).map((s) => ({
      time: formatLocalRange(s.start, s.end),
      activity: s.windowTitle.substring(0, 80),
      app: s.processName,
      activity_type: s.activityType,
      duration_minutes: Math.round(s.durationSeconds / 60),
    })),
    review: {
      open_tasks: [...new Set(openTasks)].slice(0, 10),
      possibly_completed: [...new Set(possiblyCompleted)].slice(0, 10),
      uncertain: [...new Set(uncertain)].slice(0, 10),
    },
  };
}
