import { MemoryEngine } from "@/lib/memory/engine";
import { formatLocalDate } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const getProjectMemorySchema: ToolDefinition = {
  name: "getProjectMemory",
  description: "按项目名或别名读取长期项目记忆、近期项目更新和对应证据 refs。",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "项目名、别名或用户说法，例如 小程序" },
      range_id: { type: "string", description: "可选，resolve_time_range 返回的范围" },
      start_date: { type: "string", description: "可选，YYYY-MM-DD" },
      end_date: { type: "string", description: "可选，YYYY-MM-DD" },
    },
    required: ["query"],
  },
};

export function getProjectMemory(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const query = String(args.query || "").trim();
  if (!query) return { error: "getProjectMemory requires query" };
  const range = rangeFromArgs(context, args);
  return new MemoryEngine({ db: context.db, now: context.now }).getProjectContext(
    query,
    range,
  ) as unknown as Record<string, unknown>;
}

export function rangeFromArgs(context: ToolContext, args: Record<string, unknown>) {
  const rangeId = args.range_id ? String(args.range_id) : "";
  if (rangeId) {
    const range = context.ranges.get(rangeId);
    if (!range) throw new Error(`unknown range_id: ${rangeId}`);
    return {
      startDate: formatLocalDate(range.start),
      endDate: formatLocalDate(range.end),
    };
  }
  const startDate = args.start_date ? String(args.start_date) : undefined;
  const endDate = args.end_date ? String(args.end_date) : undefined;
  return { startDate, endDate };
}
