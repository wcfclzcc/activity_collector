import { MemoryEngine } from "@/lib/memory/engine";
import { formatLocalDate } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const getDailyMemorySchema: ToolDefinition = {
  name: "getDailyMemory",
  description: "读取指定日期的 daily memory 和 daily evidence refs。",
  parameters: {
    type: "object",
    properties: {
      date: { type: "string", description: "YYYY-MM-DD" },
      range_id: { type: "string", description: "可选，单日范围" },
    },
    required: [],
  },
};

export function getDailyMemory(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const date = resolveDate(context, args);
  return new MemoryEngine({ db: context.db, now: context.now }).getDailyMemory(date);
}

function resolveDate(context: ToolContext, args: Record<string, unknown>) {
  if (args.date) return String(args.date);
  const rangeId = args.range_id ? String(args.range_id) : "";
  if (!rangeId) throw new Error("getDailyMemory requires date or range_id");
  const range = context.ranges.get(rangeId);
  if (!range) throw new Error(`unknown range_id: ${rangeId}`);
  const startDate = formatLocalDate(range.start);
  const endDate = formatLocalDate(range.end);
  if (startDate !== endDate) {
    throw new Error(
      `getDailyMemory range_id must resolve to one day, got ${startDate}..${endDate}`,
    );
  }
  return startDate;
}
