import { MemoryEngine } from "@/lib/memory/engine";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const applyUserCorrectionSchema: ToolDefinition = {
  name: "applyUserCorrection",
  description: "记录用户对项目别名或项目归属的修正，后续分类优先使用 confirmed alias。",
  parameters: {
    type: "object",
    properties: {
      incorrect_alias: { type: "string", description: "用户指出的错误说法或别名" },
      correct_project_name: { type: "string", description: "正确项目名" },
      correction_text: { type: "string", description: "用户原始修正语句" },
    },
    required: ["incorrect_alias", "correct_project_name", "correction_text"],
  },
};

export function applyUserCorrection(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const incorrectAlias = String(args.incorrect_alias || "").trim();
  const correctProjectName = String(args.correct_project_name || "").trim();
  const correctionText = String(args.correction_text || "").trim();
  if (!incorrectAlias) return { error: "applyUserCorrection requires incorrect_alias" };
  if (!correctProjectName) return { error: "applyUserCorrection requires correct_project_name" };
  if (!correctionText) return { error: "applyUserCorrection requires correction_text" };

  return new MemoryEngine({ db: context.db, now: context.now }).applyUserCorrection({
    incorrectAlias,
    correctProjectName,
    correctionText,
    source: "user",
  });
}
