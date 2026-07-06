import { MemoryEngine } from "@/lib/memory/engine";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { rangeFromArgs } from "./get-project-memory";

export const getTaskMemorySchema: ToolDefinition = {
  name: "getTaskMemory",
  description: "读取指定项目下的长期任务记忆、任务状态更新和对应证据 refs。",
  parameters: {
    type: "object",
    properties: {
      project_id: { type: "string", description: "getProjectMemory 返回的 project id" },
      range_id: { type: "string" },
      start_date: { type: "string" },
      end_date: { type: "string" },
    },
    required: ["project_id"],
  },
};

export function getTaskMemory(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const projectId = String(args.project_id || "").trim();
  if (!projectId) return { error: "getTaskMemory requires project_id" };
  return new MemoryEngine({ db: context.db, now: context.now }).getTaskContext(
    projectId,
    rangeFromArgs(context, args),
  ) as unknown as Record<string, unknown>;
}
