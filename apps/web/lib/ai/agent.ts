import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { nanoid } from "nanoid";
import { createMessage, updateConversation } from "@/lib/db/queries";
import { initDatabase } from "@/lib/repository";
import { requireExistingDirectoryEnv } from "@/lib/runtime-config";
import type { ToolContext } from "@/types/tools";
import { buildExecutablePlan, executePlan } from "./executor";
import { loadLlmConfig } from "./llm-config";
import { createPlan } from "./planner";
import { formatPlanningSummary, formatVerificationSummary } from "./planning-summary";
import {
  createAgentRunLogger,
  logStage,
  summarizeQuestion,
  type AgentRunLogger,
} from "./run-logger";
import { synthesizeAnswer } from "./synthesizer";
import { appendVerificationNotice, verifyAnswer } from "./verifier";

export interface AgentResult {
  response: Response;
  conversationId: string;
}

export async function runAgent(
  question: string,
  conversationId: string,
  recentConversation: Array<{ role: string; content: string }> = [],
): Promise<AgentResult> {
  return {
    response: streamAgentRun({ question, conversationId, recentConversation }),
    conversationId,
  };
}

function streamAgentRun({
  question,
  conversationId,
  recentConversation,
}: {
  question: string;
  conversationId: string;
  recentConversation: Array<{ role: string; content: string }>;
}) {
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const runLogger = createAgentRunLogger(conversationId);
      try {
        const startedAt = Date.now();
        runLogger.info("agent:start", {
          conversationId,
          question: summarizeQuestion(question),
          recentConversationCount: recentConversation.length,
        });
        writer.write({ type: "start" });

        const captureRoot = requireExistingDirectoryEnv("CAPTURE_ROOT");
        const llmConfig = loadLlmConfig();
        runLogger.info("agent:config", {
          model: llmConfig.model,
          baseUrl: llmConfig.base_url,
          provider: llmConfig.provider,
          timeoutSec: llmConfig.timeout_sec,
          maxToolRounds: llmConfig.max_tool_rounds,
          permissions: llmConfig.permissions,
          captureRoot,
        });
        const permissions = llmConfig.permissions;
        const db = initDatabase();
        const context: ToolContext = {
          db,
          captureRoot,
          permissions,
          now: new Date(),
          ranges: new Map(),
          profiles: new Map(),
          timelines: new Map(),
        };

        const planning = await logStage(
          runLogger,
          "planner",
          { question: summarizeQuestion(question) },
          () => createPlan(question, context, recentConversation, runLogger),
        );
        const planningSummary = formatPlanningSummary(planning);
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "plan",
          planningSummary,
          "planner",
          { question },
          planning,
        );
        await updateConversation(conversationId, {
          intent: planning.intent,
          toolCallsCount: 0,
        });

        const executablePlan = await logStage(
          runLogger,
          "buildExecutablePlan",
          { routeType: planning.routeType, recipeId: planning.recipeId },
          async () => buildExecutablePlan(planning, context),
        );

        if (executablePlan.validationStatus === "needs_clarification") {
          const execution = {
            id: nanoid(),
            planId: executablePlan.id,
            status: "skipped" as const,
            stepResults: [],
            evidence: [],
            warnings: executablePlan.validationErrors,
          };
          const draft = await logStage(
            runLogger,
            "synthesizer",
            { routeType: executablePlan.routeType, executionStatus: execution.status },
            () =>
              synthesizeAnswer({
                question,
                recentConversation,
                planning,
                executablePlan,
                execution,
                logger: runLogger,
              }),
          );
          await createMessage(
            nanoid(),
            conversationId,
            "assistant",
            "synthesis",
            draft.content,
            "synthesizer",
            { planning, execution },
            draft,
          );
          await writeFinalAnswer(writer, conversationId, draft.content);
          return;
        }

        if (executablePlan.validationStatus === "invalid") {
          throw new Error(`当前分析计划无法执行：${executablePlan.validationErrors.join("; ")}`);
        }

        const execution = await logStage(runLogger, "executePlan", {
          routeType: executablePlan.routeType,
          stepCount: executablePlan.steps.length,
        }, () => executePlan(executablePlan, context, {
          onStepStart: (step) => {
            runLogger.info("tool:start", {
              stepId: step.id,
              capability: step.capability,
              input: step.input,
            });
            writer.write({
              type: "tool-input-available",
              toolCallId: step.id,
              toolName: step.capability,
              input: step.input,
            });
          },
          onStepFinish: async (step) => {
            runLogger.info("tool:finish", {
              stepId: step.stepId,
              capability: step.capability,
              status: step.status,
              error: step.error,
              outputSummary: step.outputSummary,
            });
            if (step.status === "failed") {
              writer.write({
                type: "tool-output-error",
                toolCallId: step.stepId,
                errorText: step.error || "工具执行失败",
              });
            } else {
              writer.write({
                type: "tool-output-available",
                toolCallId: step.stepId,
                output: step.outputSummary,
              });
            }
            await createMessage(
              nanoid(),
              conversationId,
              "tool",
              "plan_step",
              `${step.capability}: ${step.status}`,
              step.capability,
              step.inputSummary,
              step.outputSummary,
            );
          },
        }));

        const draft = await logStage(
          runLogger,
          "synthesizer",
          {
            routeType: executablePlan.routeType,
            executionStatus: execution.status,
            stepCount: execution.stepResults.length,
          },
          () =>
            synthesizeAnswer({
              question,
              recentConversation,
              planning,
              executablePlan,
              execution,
              logger: runLogger,
            }),
        );
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "synthesis",
          draft.content,
          "synthesizer",
          { planning, execution },
          draft,
        );

        const verification = await logStage(
          runLogger,
          "verifier",
          { majorClaims: draft.majorClaims.length },
          async () => verifyAnswer({ draft, execution, planning }),
        );
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "verification",
          formatVerificationSummary(verification),
          "verifier",
          { majorClaims: draft.majorClaims },
          verification,
        );

        await writeFinalAnswer(
          writer,
          conversationId,
          appendVerificationNotice(draft.content, verification),
        );
        runLogger.info("agent:success", {
          conversationId,
          elapsedMs: Date.now() - startedAt,
        });
      } catch (error) {
        const message = formatAgentError(error);
        runLogger.error("agent:error", error, { conversationId, message });
        const messageWithLog = `${message}\n\n诊断日志：${runLogger.logPath}\nrunId：${runLogger.runId}`;
        await markConversationFailed(conversationId, messageWithLog);
        throw new Error(messageWithLog, { cause: error });
      }
    },
    onError: (error) => {
      console.error("[Agent] stream failed:", error);
      return formatAgentError(error);
    },
  });

  return createUIMessageStreamResponse({ stream });
}

function formatAgentError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return String(error);
}

async function markConversationFailed(conversationId: string, message: string) {
  try {
    await createMessage(nanoid(), conversationId, "assistant", "answer", `错误：${message}`);
    await updateConversation(conversationId, { status: "failed", answer: `错误：${message}` });
  } catch (error) {
    console.error("[Agent] 保存失败状态失败:", error);
  }
}

async function writeFinalAnswer(
  writer: Parameters<Parameters<typeof createUIMessageStream>[0]["execute"]>[0]["writer"],
  conversationId: string,
  answer: string,
) {
  await createMessage(nanoid(), conversationId, "assistant", "answer", answer);
  await updateConversation(conversationId, { status: "completed", answer });

  const textId = nanoid();
  writer.write({ type: "text-start", id: textId });
  writer.write({ type: "text-delta", id: textId, delta: answer });
  writer.write({ type: "text-end", id: textId });
  writer.write({ type: "finish", finishReason: "stop" });
}
