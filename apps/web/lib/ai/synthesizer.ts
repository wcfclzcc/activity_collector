import { generateText, Output } from "ai";
import { z } from "zod";
import { buildConversationContext, type ConversationContextMessage } from "./conversation-context";
import { getLlmConfig, getLlmTimeout, getModel, supportsTemperature } from "./models";
import type {
  ExecutablePlan,
  ExecutionResult,
  ExecutionStepResult,
  FinalAnswerDraft,
  PlanningResult,
} from "./plan-schema";
import { finalAnswerDraftSchema } from "./plan-schema";
import { logStage, type AgentRunLogger } from "./run-logger";

export async function synthesizeAnswer(input: {
  question: string;
  recentConversation?: ConversationContextMessage[];
  planning: PlanningResult;
  executablePlan: ExecutablePlan;
  execution: ExecutionResult;
  logger?: AgentRunLogger;
}): Promise<FinalAnswerDraft> {
  try {
    const llmConfig = getLlmConfig();
    const prompt = toSynthesisPromptText(input);
    const generateDraft = () =>
      generateText({
        model: getModel(undefined, llmConfig),
        maxOutputTokens: 1800,
        timeout: getLlmTimeout(llmConfig),
        ...(supportsTemperature(llmConfig) ? { temperature: 0.2 } : {}),
        system:
          "你是个人电脑活动分析系统的中文回答生成器。所有回答必须由大模型基于已提供的对话上下文、本地工具结果和OCR文本生成。不要使用模板式空话，不要编造未执行的结果；证据不足时明确说明限制。直接输出最终中文 Markdown，不要输出 JSON。",
        prompt,
      });
    const { text } = input.logger
      ? await logStage(
          input.logger,
          "llm:synthesisDraft",
          {
            model: llmConfig.model,
            timeoutSec: llmConfig.timeout_sec,
            promptChars: prompt.length,
            stepCount: input.execution.stepResults.length,
          },
          generateDraft,
        )
      : await generateDraft();
    const content = text.trim();
    if (!content) throw new Error("Synthesizer returned empty content");
    const baseDraft = {
      content,
      sections: [],
      majorClaims: [],
      assumptionsShown: input.planning.assumptions,
    };
    if (input.planning.routeType === "direct_answer" || input.planning.needsClarification) {
      return baseDraft;
    }
    return await extractAnswerClaims({ ...input, content, baseDraft });
  } catch (error) {
    console.error("[Synthesizer] LLM synthesis failed:", error);
    throw error;
  }
}

async function extractAnswerClaims(input: {
  question: string;
  planning: PlanningResult;
  executablePlan: ExecutablePlan;
  execution: ExecutionResult;
  content: string;
  baseDraft: FinalAnswerDraft;
  logger?: AgentRunLogger;
}): Promise<FinalAnswerDraft> {
  const llmConfig = getLlmConfig();
  const prompt = JSON.stringify({
    question: input.question,
    finalMarkdown: input.content,
    requiredContent: input.content,
    allowedStepIds: input.execution.stepResults.map((step) => step.stepId),
    evidenceRefs: input.execution.evidence.map((item, index) => ({
      id: `evidence_${index + 1}`,
      summary: item.summary,
      type: item.type,
      timeRange: item.timeRange,
    })),
    instructions:
      "返回 FinalAnswerDraft JSON。content 必须与 requiredContent 完全一致。majorClaims 只列回答中的主要事实结论；每个 sourceStepIds 只能来自 allowedStepIds；没有证据但回答已明确不确定时 uncertainty 用 medium/high，否则用 none/low。",
  });
  const extractClaims = () =>
    generateText({
      model: getModel(undefined, llmConfig),
      output: Output.object({ schema: finalAnswerDraftSchema }),
      timeout: getLlmTimeout(llmConfig),
      ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
      providerOptions: { openai: { strictJsonSchema: false } },
      system:
        "你是活动分析回答的证据标注器。只根据已给的最终回答和执行步骤，抽取主要结论及其来源。不要新增结论，不要改写回答内容。",
      prompt,
    });
  const { output } = input.logger
    ? await logStage(
        input.logger,
        "llm:claimExtraction",
        {
          model: llmConfig.model,
          timeoutSec: llmConfig.timeout_sec,
          promptChars: prompt.length,
          answerChars: input.content.length,
          allowedStepIds: input.execution.stepResults.map((step) => step.stepId),
        },
        extractClaims,
      )
    : await extractClaims();

  const draft = finalAnswerDraftSchema.parse(output);
  if (draft.content.trim() !== input.content) {
    throw new Error("Claim extractor changed synthesized answer content");
  }
  const allowedStepIds = new Set(input.execution.stepResults.map((step) => step.stepId));
  const invalidStepIds = draft.majorClaims.flatMap((claim) =>
    claim.sourceStepIds.filter((stepId) => !allowedStepIds.has(stepId)),
  );
  if (invalidStepIds.length > 0) {
    throw new Error(`Claim extractor returned unknown sourceStepIds: ${invalidStepIds.join(", ")}`);
  }
  return {
    ...input.baseDraft,
    sections: draft.sections,
    majorClaims: draft.majorClaims,
    assumptionsShown: draft.assumptionsShown,
  };
}

function toSynthesisPromptInput(input: {
  question: string;
  recentConversation?: ConversationContextMessage[];
  planning: PlanningResult;
  executablePlan: ExecutablePlan;
  execution: ExecutionResult;
}) {
  return {
    question: input.question,
    recentConversation: buildConversationContext(input.recentConversation ?? []),
    planning: {
      intent: input.planning.intent,
      routeType: input.planning.routeType,
      timeRangeHint: input.planning.timeRangeHint,
      target: input.planning.target,
      outputStyle: input.planning.outputStyle,
      assumptions: input.planning.assumptions,
      needsClarification: input.planning.needsClarification,
      clarificationQuestion: input.planning.clarificationQuestion,
      recipeId: input.planning.recipeId,
    },
    executablePlan: {
      routeType: input.executablePlan.routeType,
      steps: input.executablePlan.steps.map((step) => ({
        id: step.id,
        capability: step.capability,
        reason: step.reason,
      })),
      validationStatus: input.executablePlan.validationStatus,
      validationErrors: input.executablePlan.validationErrors,
    },
    execution: {
      status: input.execution.status,
      dataCoverage: input.execution.dataCoverage,
      warnings: input.execution.warnings,
      stepResults: input.execution.stepResults.map(compactStepResult),
    },
  };
}

function toSynthesisPromptText(input: {
  question: string;
  recentConversation?: ConversationContextMessage[];
  planning: PlanningResult;
  executablePlan: ExecutablePlan;
  execution: ExecutionResult;
}) {
  const payload = toSynthesisPromptInput(input);
  const lines = [
    `用户问题：${payload.question}`,
    payload.recentConversation.length > 0
      ? `同一对话上下文：${JSON.stringify(payload.recentConversation)}`
      : "同一对话上下文：无",
    `意图：${payload.planning.intent}`,
    `路线：${payload.planning.routeType}`,
    `时间提示：${payload.planning.timeRangeHint ?? "未指定"}`,
    `目标：${JSON.stringify(payload.planning.target ?? {})}`,
    `输出风格：${payload.planning.outputStyle.format}/${payload.planning.outputStyle.detailLevel}`,
    `执行状态：${payload.execution.status}`,
    `数据覆盖：${JSON.stringify(payload.execution.dataCoverage ?? {})}`,
    "回答要求：",
    "- 先给可执行结论，再给证据和不确定性。",
    "- 对日报、周报、项目进度、工作复盘，要输出：已完成/推进中的工作、时间和注意力分布、阻塞或风险、下一步建议。",
    "- 项目名称、窗口标题、代码库名、网页标题和OCR文本可能指向同一件事，要主动关联，不要只按字面匹配。",
    "- 如果有OCR文本，必须优先使用它补足窗口标题无法表达的页面、聊天、任务和文档内容。",
    "- 不要输出泛泛而谈的管理建议；每条建议必须能从工具结果或OCR文本追溯到原因。",
  ];

  if (payload.execution.warnings.length > 0) {
    lines.push(`警告：${payload.execution.warnings.join("；")}`);
  }

  for (const step of payload.execution.stepResults) {
    lines.push(
      `工具结果 ${step.stepId}(${step.capability}) ${step.status}：${formatStepOutput(step.outputSummary)}`,
    );
  }

  return lines.join("\n");
}

function formatStepOutput(output: unknown): string {
  if (!output || typeof output !== "object") return String(output ?? "");
  const record = output as Record<string, unknown>;
  if (record.topWindows) {
    return `topWindows=${formatRows(record.topWindows)}`;
  }
  if (record.timelineSegments) {
    return `timelineSegments=${formatRows(record.timelineSegments)} total=${record.totalSegments ?? ""}`;
  }
  if (record.evidenceSamples) {
    return `evidenceSamples=${formatRows(record.evidenceSamples)} total=${record.totalEvidence ?? ""}`;
  }
  if (record.sessions) {
    return `sessions=${formatRows(record.sessions)} total=${record.totalSessions ?? ""}`;
  }
  return JSON.stringify(record);
}

function formatRows(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((item) =>
      Object.entries(asRecord(item))
        .filter(([, field]) => field !== undefined && field !== "")
        .map(([key, field]) => `${key}:${String(field).slice(0, 80)}`)
        .join(", "),
    )
    .join(" | ");
}

function compactStepResult(step: ExecutionStepResult) {
  return {
    stepId: step.stepId,
    capability: step.capability,
    status: step.status,
    outputSummary: compactStepOutput(step),
    error: step.error,
  };
}

function compactStepOutput(step: ExecutionStepResult): unknown {
  const output = step.outputSummary;
  if (step.capability === "resolve_time_range") {
    return {
      requestedRange: output.requested_range,
      profile: output.profile,
    };
  }
  if (step.capability === "get_activity_profile") {
    return { profile: output.profile };
  }
  if (step.capability === "get_top_windows") {
    return {
      rangeId: output.range_id,
      topWindows: sampleFrom(output.windows).map((item) => {
        const row = asRecord(item);
        return {
          processName: row.processName ?? row.process_name,
          firstSeen: row.firstSeen ?? row.first_seen,
          lastSeen: row.lastSeen ?? row.last_seen,
          durationSeconds: row.durationSeconds ?? row.duration_seconds,
          eventCount: row.eventCount ?? row.event_count,
        };
      }),
      totalWindowRows: countFrom(output.windows),
    };
  }
  if (step.capability === "get_timeline" || step.capability === "search_topic") {
    return {
      rangeId: output.range_id,
      topic: output.topic,
      timelineSegments: sampleFrom(output.segments).map((item) => {
        const row = asRecord(item);
        return {
          time: row.time,
          start: row.start,
          end: row.end,
          durationSeconds: row.duration_seconds,
          processName: row.process_name,
          activityType: row.activity_type,
          eventCount: row.event_count,
        };
      }),
      totalSegments: countFrom(output.segments),
    };
  }
  if (step.capability === "get_evidence") {
    return {
      evidenceSamples: sampleFrom(output.evidence).map((item) => {
        const row = asRecord(item);
        return {
          type: row.type,
          timestamp: row.timestamp,
          title: row.title,
          sourceId: row.sourceId ?? row.source_id,
          processName: row.process_name,
          windowTitle: row.window_title,
          ocrText: row.ocr_text,
          ocrConfidence: row.ocr_confidence,
        };
      }),
      totalEvidence: countFrom(output.evidence),
    };
  }
  if (step.capability === "ocrScreenshots") {
    return {
      ocrResults: sampleFrom(output.results).map((item) => {
        const row = asRecord(item);
        return {
          screenshotId: row.screenshot_id,
          processName: row.process_name,
          windowTitle: row.window_title,
          confidence: row.confidence,
          text: row.text,
        };
      }),
      totalOcrResults: countFrom(output.results),
    };
  }
  if (step.capability === "generateProjectProgress") {
    const report = asRecord(output.report);
    return {
      rangeId: output.range_id,
      projectKeywords: output.project_keywords,
      matchingSegments: output.matching_segments,
      totalMinutes: output.total_minutes,
      segments: sampleFrom(output.segments),
      report: {
        project: report.project,
        progressSummary: report.progress_summary,
        completedWork: report.completed_work,
        openTasks: report.open_tasks,
        risks: report.risks,
      },
    };
  }
  if (step.capability === "detectOpenTasks") {
    return {
      rangeId: output.range_id,
      tasks: sampleFrom(output.tasks).map((item) => {
        const row = asRecord(item);
        return {
          task: row.task,
          text: row.text,
          source: row.source,
          timestamp: row.timestamp,
          confidence: row.confidence,
          context: row.context,
        };
      }),
      totalTasks: countFrom(output.tasks),
    };
  }
  if (step.capability === "reconstructWorkSession") {
    return {
      rangeId: output.range_id,
      sessions: sampleFrom(output.sessions).map((item) => {
        const row = asRecord(item);
        return {
          start: row.start,
          end: row.end,
          problem: row.problem,
          background: row.background,
          timeline: Array.isArray(row.timeline) ? row.timeline.slice(0, 5) : [],
          keyFindings: row.key_findings,
          solution: row.solution,
          remainingIssues: row.remaining_issues,
        };
      }),
      totalSessions: countFrom(output.sessions),
    };
  }
  return compactValue(output, 0);
}

function sampleFrom(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.slice(0, 3);
  const record = asRecord(value);
  const sample = record.sample;
  return Array.isArray(sample) ? sample.slice(0, 3) : [];
}

function countFrom(value: unknown): unknown {
  if (Array.isArray(value)) return value.length;
  return asRecord(value).count;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function compactValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 240 ? `${value.slice(0, 240)}...` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 3).map((item) => compactValue(item, depth + 1));
  if (depth >= 3) return "[object]";

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 12)
      .map(([key, item]) => [key, compactValue(item, depth + 1)]),
  );
}

export const synthesisInputSchema = z.object({
  question: z.string(),
  planning: z.unknown(),
  executablePlan: z.unknown(),
  execution: z.unknown(),
});
