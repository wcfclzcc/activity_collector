import { MemoryEngine } from "@/lib/memory/engine";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { rangeFromArgs } from "./get-project-memory";

export const searchMemoryEvidenceSchema: ToolDefinition = {
  name: "searchMemoryEvidence",
  description: "搜索长期记忆中的证据 refs，用于从 memory 结论回溯原始 raw/frame/interaction 来源。",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string" },
      range_id: { type: "string" },
      start_date: { type: "string" },
      end_date: { type: "string" },
    },
    required: ["query"],
  },
};

export function searchMemoryEvidence(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const query = String(args.query || "").trim();
  if (!query) return { error: "searchMemoryEvidence requires query" };
  return new MemoryEngine({ db: context.db, now: context.now }).searchMemoryEvidence(
    query,
    rangeFromArgs(context, args),
  );
}
