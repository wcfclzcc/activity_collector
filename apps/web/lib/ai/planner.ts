import { generateText, Output } from "ai";
import type { ToolContext } from "@/types/tools";
import { getCapabilityDescriptors } from "./capabilities";
import { buildContextualQuestion, buildConversationContext } from "./conversation-context";
import { getLlmConfig, getLlmTimeout, getModel, supportsTemperature } from "./models";
import { type PlanningResult, planningResultSchema, validatePlanningResult } from "./plan-schema";
import { PLANNER_PROMPT } from "./prompts";
import { getRecipeDescriptors } from "./recipes";
import { type AgentRunLogger, logStage } from "./run-logger";

export async function createPlan(
  question: string,
  context: ToolContext,
  recentConversation: Array<{ role: string; content: string }> = [],
  logger?: AgentRunLogger,
): Promise<PlanningResult> {
  const capabilities = getCapabilityDescriptors(context);
  const recipes = getRecipeDescriptors();
  const conversationContext = buildConversationContext(recentConversation);
  const contextualQuestion = buildContextualQuestion(question, conversationContext);
  const llmConfig = getLlmConfig();

  try {
    const prompt = JSON.stringify({
      question,
      contextualQuestion,
      now: context.now?.toISOString() ?? new Date().toISOString(),
      locale: "zh-CN",
      availableCapabilities: capabilities,
      availableRecipes: recipes,
      recentConversation: conversationContext,
    });
    const planWithModel = () =>
      generateText({
        model: getModel(undefined, llmConfig),
        output: Output.object({ schema: planningResultSchema }),
        timeout: getLlmTimeout(llmConfig),
        ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
        providerOptions: { openai: { strictJsonSchema: false } },
        system: `${PLANNER_PROMPT}\n\n只输出 JSON 对象，不要 Markdown，不要解释。根对象只能使用 PlanningResult 字段：intent、complexity、routeType、confidence、timeRangeHint、target、outputStyle、assumptions、needsClarification、clarificationQuestion、recipeId、customPlan。不要输出 parameters，也不要把 timeRangeHint/target/outputStyle 包在 parameters 里。optional 字段不用时直接省略，不要写 null。outputStyle 必须是对象，包含 format、detailLevel、includeEvidence、includeScreenshots。outputStyle.format 只能是 "answer"、"report"、"meeting_update"、"blog_draft" 之一；快速问答用 "answer"，日报/周报/项目进度/任务回顾/复盘用 "report"，禁止输出 "summary"。recipe 路线示例：{"intent":"daily_report","complexity":"recipe","routeType":"recipe","confidence":0.9,"timeRangeHint":"今天","target":{"keywords":[]},"outputStyle":{"format":"report","detailLevel":"normal","includeEvidence":true,"includeScreenshots":true},"assumptions":[],"needsClarification":false,"recipeId":"daily_report"}。`,
        prompt,
      });
    const { output } = logger
      ? await logStage(
          logger,
          "llm:planner",
          {
            model: llmConfig.model,
            timeoutSec: llmConfig.timeout_sec,
            promptChars: prompt.length,
            capabilityCount: capabilities.length,
            recipeCount: recipes.length,
          },
          planWithModel,
        )
      : await planWithModel();

    return validatePlanningResult(
      output,
      capabilities.map((capability) => capability.name),
    );
  } catch (error) {
    console.error("[Planner] LLM planning failed:", error);
    throw error;
  }
}

export function applyConversationCorrection(
  question: string,
  recentConversation: Array<{ role: string; content: string }>,
) {
  if (!/(不是|改成|更正|纠正|其实是)/.test(question)) return question;
  const previousUser = [...recentConversation]
    .reverse()
    .find((message) => message.role === "user")?.content;
  if (!previousUser) return question;
  return `${previousUser}\n用户纠正：${question}`;
}
