import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { nanoid } from "nanoid";
import { createMessage, updateConversation } from "@/lib/db/queries";
import { initDatabase } from "@/lib/repository";
import { requireExistingDirectoryEnv } from "@/lib/runtime-config";
import type { ToolContext } from "@/types/tools";
import { runEvidenceLoop } from "./evidence-loop";
import { loadLlmConfig } from "./llm-config";
import {
  createAgentRunLogger,
  logStage,
  summarizeQuestion,
} from "./run-logger";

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

        const analysis = await logStage(
          runLogger,
          "evidenceLoop",
          { question: summarizeQuestion(question) },
          () =>
            runEvidenceLoop({
              question,
              context,
              recentConversation,
              logger: runLogger,
              callbacks: {
                onThinking: async (message, data) => {
                  runLogger.info("analysis:thinking", { message, data });
                  await createMessage(
                    nanoid(),
                    conversationId,
                    "assistant",
                    "thinking",
                    message,
                    "evidence_loop",
                    data,
                  );
                },
                onToolStart: (call) => {
                  runLogger.info("tool:start", {
                    stepId: call.id,
                    capability: call.toolName,
                    input: call.input,
                    purpose: call.purpose,
                  });
                  writer.write({
                    type: "tool-input-available",
                    toolCallId: call.id,
                    toolName: call.toolName,
                    input: call.input,
                  });
                },
                onToolFinish: async (item) => {
                  runLogger.info("tool:finish", {
                    stepId: item.toolCallId,
                    capability: item.toolName,
                    outputSummary: item.summary,
                  });
                  writer.write({
                    type: "tool-output-available",
                    toolCallId: item.toolCallId,
                    output: item.data,
                  });
                  await createMessage(
                    nanoid(),
                    conversationId,
                    "tool",
                    "tool_result",
                    `${item.toolName}: ${item.summary}`,
                    item.toolName,
                    item.input,
                    { id: item.id, summary: item.summary, data: item.data },
                  );
                },
              },
            }),
        );
        await updateConversation(conversationId, {
          intent: analysis.understanding.intent,
          toolCallsCount: analysis.toolCallsCount,
          ...extractConversationRange(analysis.evidence),
        });
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "plan",
          JSON.stringify(
            {
              intent: analysis.understanding.intent,
              target: analysis.understanding.target,
              rounds: analysis.rounds.map((round) => ({
                round: round.round,
                status: round.decision.status,
                reasoning: round.decision.reasoning,
                toolCalls: round.decision.nextToolCalls.map((call) => call.toolName),
              })),
            },
            null,
            2,
          ),
          "evidence_loop",
          { question },
          {
            understanding: analysis.understanding,
            rounds: analysis.rounds,
          },
        );
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "synthesis",
          analysis.draft.content,
          "evidence_synthesizer",
          { evidenceCount: analysis.evidence.length },
          analysis.draft,
        );
        await createMessage(
          nanoid(),
          conversationId,
          "assistant",
          "verification",
          JSON.stringify(analysis.verification, null, 2),
          "evidence_verifier",
          { majorClaims: analysis.draft.majorClaims },
          analysis.verification,
        );

        await writeFinalAnswer(writer, conversationId, analysis.draft.content);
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

function extractConversationRange(evidence: Array<{ toolName: string; data: unknown }>) {
  const rangeEvidence = evidence.find((item) => item.toolName === "resolve_time_range");
  const data = rangeEvidence?.data;
  if (!data || typeof data !== "object") return {};
  const requestedRange = (data as Record<string, unknown>).requested_range;
  if (!requestedRange || typeof requestedRange !== "object") return {};
  const record = requestedRange as Record<string, unknown>;
  return {
    timeRangeStart: typeof record.start === "string" ? record.start : undefined,
    timeRangeEnd: typeof record.end === "string" ? record.end : undefined,
  };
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
