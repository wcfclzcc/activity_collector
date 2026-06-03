import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";

export const getDevContextSchema: ToolDefinition = {
  name: "getDevContext",
  description: "获取开发上下文（文件路径、仓库信息），筛选开发工具进程。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      query: { type: "string", description: "关键词过滤" },
      apps: { type: "array", items: { type: "string" }, description: "应用过滤" },
      limit: { type: "integer", default: 50 },
    },
    required: ["range_id"],
  },
};

export function getDevContext(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const query = String(args.query || "").toLowerCase();
  const apps = Array.isArray(args.apps) ? args.apps.map(String) : [];
  const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 100);

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const devApps = apps.length > 0
    ? new Set(apps.map((a) => a.toLowerCase()))
    : new Set(["code", "cursor", "pycharm", "idea", "terminal", "cmd", "powershell", "windowsterminal", "git"]);

  const windows = repository.aggregateWindows(range, 5000);

  const results = windows
    .filter((w) => {
      const isDev = Array.from(devApps).some((da) =>
        w.processName.toLowerCase().includes(da)
      );
      if (!isDev) return false;
      if (query) {
        const combined = `${w.windowTitle} ${w.processName}`.toLowerCase();
        if (!combined.includes(query)) return false;
      }
      return true;
    })
    .slice(0, limit)
    .map((w) => ({
      timestamp: w.firstSeen.toISOString(),
      process_name: w.processName,
      window_title: w.windowTitle,
      file_path: "",
      repo: "",
      duration_seconds: w.durationSeconds,
      interaction_summary: {
        keyboard_events: w.keyboardEvents,
        mouse_events: w.mouseEvents,
      },
    }));

  return { range_id: rangeId, dev_context: results };
}
