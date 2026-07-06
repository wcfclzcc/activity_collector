import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { assertToolPermission } from "./permissions";

export const getBrowserContextSchema: ToolDefinition = {
  name: "getBrowserContext",
  description: "获取浏览器访问上下文，从窗口标题提取 URL 和页面标题。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      query: { type: "string", description: "关键词过滤", default: "" },
      limit: { type: "integer", default: 50 },
    },
    required: ["range_id"],
  },
};

export function getBrowserContext(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  assertToolPermission(context, "browserContext", "getBrowserContext");
  const rangeId = String(args.range_id || "");
  const query = String(args.query || "").toLowerCase();
  const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 100);

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const browserProcesses = ["chrome", "edge", "firefox", "msedge", "brave", "opera"];
  const windows = repository.aggregateWindows(range, 5000);

  const browserWindows = windows
    .filter((w) => {
      const lower = `${w.processName} ${w.windowTitle}`.toLowerCase();
      const isBrowser = browserProcesses.some((bp) => lower.includes(bp));
      if (!isBrowser) return false;
      if (query && !lower.includes(query)) return false;
      return true;
    })
    .slice(0, limit);

  const browserContext = browserWindows.map((w) => ({
    timestamp: formatLocalDateTime(w.firstSeen),
    window_title: w.windowTitle,
    url: "",
    domain: "",
    process_name: w.processName,
    duration_seconds: w.durationSeconds,
  }));

  return {
    range_id: rangeId,
    browser_windows: browserWindows,
    browser_context: browserContext,
  };
}
