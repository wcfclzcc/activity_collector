import { generateText } from "ai";
import { z } from "zod";
import { createTools } from "@/lib/tools";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { getCapabilityDescriptors } from "./capabilities";
import { buildConversationContext, type ConversationContextMessage } from "./conversation-context";
import { getLlmConfig, getLlmTimeout, getModel, supportsTemperature } from "./models";
import type { FinalAnswerDraft, VerificationResult } from "./plan-schema";
import { finalAnswerDraftSchema } from "./plan-schema";
import { type AgentRunLogger, logStage } from "./run-logger";

const MAX_EVIDENCE_ROUNDS = 3;
const MAX_TOOL_CALLS_PER_ROUND = 4;
const EXPLICIT_RECENT_DURATION_RE =
  /最近\s*(\d+|[一二两三四五六七八九十两〇零]+)\s*(?:[天日]|(?:个)?(?:周|星期|礼拜)|(?:个)?月)/;

const analysisIntentSchema = z.enum([
  "quick_app_usage",
  "quick_activity_lookup",
  "daily_report",
  "weekly_report",
  "project_progress",
  "task_review",
  "focus_review",
  "work_session_review",
  "blog_draft",
  "memory_correction",
  "ad_hoc_activity_question",
  "non_activity_chat",
]);

const questionUnderstandingSchema = z.object({
  intent: analysisIntentSchema,
  activityQuestion: z.boolean(),
  confidence: z.number().min(0).max(1),
  timeRange: z.object({
    status: z.enum(["explicit", "relative", "missing", "not_required"]),
    query: z.string().optional(),
    defaultRecentDays: z.number().int().min(1).max(90).optional(),
  }),
  target: z
    .object({
      project: z.string().optional(),
      app: z.string().optional(),
      topic: z.string().optional(),
      keywords: z.array(z.string()).default([]),
    })
    .default({ keywords: [] }),
  correction: z
    .object({
      incorrectAlias: z.string().min(1),
      correctProjectName: z.string().min(1),
      correctionText: z.string().min(1),
    })
    .optional(),
  missingInformation: z.array(z.string()).default([]),
  evidenceGoals: z.array(z.string()).default([]),
  clarificationQuestion: z.string().optional(),
});

const toolCallDecisionSchema = z.object({
  id: z.string().min(1),
  toolName: z.string().min(1),
  input: z.record(z.unknown()).default({}),
  purpose: z.string().min(1),
});

const evidenceDecisionSchema = z.object({
  status: z.enum(["need_more_evidence", "ready_to_answer", "need_clarification", "failed"]),
  reasoning: z.string().min(1),
  nextToolCalls: z.array(toolCallDecisionSchema).default([]),
  clarificationQuestion: z.string().optional(),
  failureReason: z.string().optional(),
  answerPlan: z.array(z.string()).default([]),
});

const evidenceClaimDraftSchema = z.object({
  content: z.string(),
  sections: z.array(z.object({ title: z.string(), summary: z.string() })).default([]),
  majorClaims: z
    .array(
      z.object({
        claim: z.string(),
        sourceCallIds: z.array(z.string()).default([]),
        evidenceRefs: z.array(z.string()).default([]),
        uncertainty: z.enum(["none", "low", "medium", "high"]).default("none"),
      }),
    )
    .default([]),
  assumptionsShown: z.array(z.string()).default([]),
});

export type QuestionUnderstanding = z.infer<typeof questionUnderstandingSchema>;
export type EvidenceDecision = z.infer<typeof evidenceDecisionSchema>;
export type EvidenceToolCall = z.infer<typeof toolCallDecisionSchema>;

export interface EvidenceLedgerItem {
  id: string;
  round: number;
  toolCallId: string;
  toolName: string;
  purpose: string;
  input: Record<string, unknown>;
  summary: string;
  data: unknown;
}

export interface EvidenceRound {
  round: number;
  decision: EvidenceDecision;
  toolResults: EvidenceLedgerItem[];
}

export interface EvidenceLoopResult {
  understanding: QuestionUnderstanding;
  rounds: EvidenceRound[];
  evidence: EvidenceLedgerItem[];
  draft: FinalAnswerDraft;
  verification: VerificationResult;
  toolCallsCount: number;
}

export interface EvidenceLoopCallbacks {
  onThinking?: (message: string, data?: Record<string, unknown>) => void | Promise<void>;
  onToolStart?: (call: EvidenceToolCall) => void | Promise<void>;
  onToolFinish?: (item: EvidenceLedgerItem) => void | Promise<void>;
}

export async function runEvidenceLoop(input: {
  question: string;
  context: ToolContext;
  recentConversation?: ConversationContextMessage[];
  logger?: AgentRunLogger;
  callbacks?: EvidenceLoopCallbacks;
}): Promise<EvidenceLoopResult> {
  const understanding = await understandQuestion(input);
  validateUnderstanding(understanding);
  await input.callbacks?.onThinking?.("已完成问题理解", {
    intent: understanding.intent,
    timeRange: understanding.timeRange,
    target: understanding.target,
  });

  if (
    understanding.activityQuestion &&
    understanding.intent !== "memory_correction" &&
    understanding.timeRange.status === "missing"
  ) {
    const question = requiredClarification(understanding, "活动问题缺少时间范围");
    return clarificationResult(input.question, understanding, question);
  }

  if (needsRelativeRangeClarification(understanding)) {
    return clarificationResult(input.question, understanding, relativeRangeClarification());
  }

  if (needsIntentClarification(understanding)) {
    return clarificationResult(input.question, understanding, intentClarification());
  }

  if (!understanding.activityQuestion && understanding.intent !== "memory_correction") {
    const draft = await synthesizeEvidenceAnswer({
      ...input,
      understanding,
      rounds: [],
      evidence: [],
      finalDecision: {
        status: "ready_to_answer",
        reasoning: "非活动数据问题，不需要调用本地活动工具。",
        nextToolCalls: [],
        answerPlan: [],
      },
    });
    return {
      understanding,
      rounds: [],
      evidence: [],
      draft,
      verification: { status: "passed", claimChecks: [], warnings: [], requiredRevision: false },
      toolCallsCount: 0,
    };
  }

  const rounds: EvidenceRound[] = [];
  const evidence: EvidenceLedgerItem[] = [];
  const executedKeys = new Set<string>();

  const initialCalls = buildInitialProbeCalls(understanding);
  const initialResults = await executeToolCalls({
    round: 0,
    calls: initialCalls,
    context: input.context,
    callbacks: input.callbacks,
    executedKeys,
    priorEvidence: [],
  });
  evidence.push(...initialResults);
  rounds.push({
    round: 0,
    decision: {
      status: "need_more_evidence",
      reasoning: initialCalls.some((call) => call.toolName.includes("Memory"))
        ? "初始探测执行：时间范围和长期记忆读取；记忆不足时再回查原始证据。"
        : "初始探测执行：时间范围、数据覆盖、主要窗口和轻量时间线。",
      nextToolCalls: initialCalls,
      answerPlan: [],
    },
    toolResults: initialResults,
  });

  let finalDecision: EvidenceDecision | undefined;
  for (let round = 1; round <= MAX_EVIDENCE_ROUNDS; round++) {
    const decision = await decideNextEvidence({
      ...input,
      understanding,
      rounds,
      evidence,
      round,
    });
    validateDecision(decision, createTools(input.context).tools);
    await input.callbacks?.onThinking?.(`第 ${round} 轮证据决策：${decision.status}`, {
      reasoning: decision.reasoning,
      toolCalls: decision.nextToolCalls.map((call) => call.toolName),
    });

    if (decision.status === "need_clarification") {
      const question = requiredClarification(decision, "证据循环要求澄清");
      return clarificationResult(input.question, understanding, question, rounds, evidence);
    }

    if (decision.status === "failed") {
      throw new Error(requiredFailureReason(decision));
    }

    if (decision.status === "ready_to_answer") {
      finalDecision = decision;
      rounds.push({ round, decision, toolResults: [] });
      break;
    }

    const toolResults = await executeToolCalls({
      round,
      calls: decision.nextToolCalls,
      context: input.context,
      callbacks: input.callbacks,
      executedKeys,
      priorEvidence: evidence,
    });
    evidence.push(...toolResults);
    rounds.push({ round, decision, toolResults });
  }

  if (!finalDecision) {
    throw new Error(
      `证据循环达到最大轮次 ${MAX_EVIDENCE_ROUNDS} 后仍未满足回答条件；拒绝生成无证据结论。`,
    );
  }

  const draft = await synthesizeEvidenceAnswer({
    ...input,
    understanding,
    rounds,
    evidence,
    finalDecision,
  });
  const verification = await verifyEvidenceAnswer({
    ...input,
    draft,
    evidence,
  });
  if (verification.requiredRevision) {
    throw new Error(`证据校验失败：${verification.warnings.join("; ")}`);
  }

  return {
    understanding,
    rounds,
    evidence,
    draft,
    verification,
    toolCallsCount: evidence.length,
  };
}

async function understandQuestion(input: {
  question: string;
  context: ToolContext;
  recentConversation?: ConversationContextMessage[];
  logger?: AgentRunLogger;
}) {
  const llmConfig = getLlmConfig();
  const prompt = JSON.stringify({
    question: input.question,
    now: input.context.now?.toISOString() ?? new Date().toISOString(),
    locale: "zh-CN",
    recentConversation: buildConversationContext(input.recentConversation ?? []),
    availableCapabilities: getCapabilityDescriptors(input.context),
    requiredJsonShape: {
      intent:
        "one of quick_app_usage, quick_activity_lookup, daily_report, weekly_report, project_progress, task_review, focus_review, work_session_review, blog_draft, memory_correction, ad_hoc_activity_question, non_activity_chat",
      activityQuestion: "boolean",
      confidence: "number 0..1",
      timeRange: {
        status: "explicit | relative | missing | not_required",
        query: "string, required unless status is missing/not_required",
        defaultRecentDays: "integer 1..90, required only for relative ranges that need it",
      },
      target: {
        project: "optional string",
        app: "optional string",
        topic: "optional string",
        keywords: "string[]",
      },
      correction:
        "optional object for memory_correction: incorrectAlias, correctProjectName, correctionText",
      missingInformation: "string[]",
      evidenceGoals: "string[]",
      clarificationQuestion: "optional string; omit the field when not needed, never null",
    },
    validExample: {
      intent: "daily_report",
      activityQuestion: true,
      confidence: 0.9,
      timeRange: { status: "explicit", query: "2026-06-16" },
      target: { keywords: [] },
      missingInformation: [],
      evidenceGoals: ["数据覆盖", "主要应用窗口", "时间线", "截图 OCR 证据"],
    },
    instruction:
      "理解用户问题，输出结构化 JSON。禁止输出 capabilityPlan、parameters、needsClarification、isExplicit、expression、generate_daily_report 等旧字段。活动数据问题必须识别时间范围；memory_correction 不需要时间范围，必须设置 timeRange.status=not_required。其他活动问题如果用户没有给时间范围，不要替他默认，必须给 clarificationQuestion。relative 时间范围如果需要默认天数，必须显式写 defaultRecentDays。像“最近十天/最近10天”这种 query 已包含明确天数，不需要 defaultRecentDays。",
  });
  const call = () =>
    generateText({
      model: getModel(undefined, llmConfig),
      maxOutputTokens: 1200,
      timeout: getLlmTimeout(llmConfig),
      ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
      system:
        "你是个人电脑活动分析系统的问题理解器。只输出一个可被 JSON.parse 解析的 JSON 对象，不要 Markdown，不要代码块。根对象只能使用这些字段：intent、activityQuestion、confidence、timeRange、target、correction、missingInformation、evidenceGoals、clarificationQuestion。用户说“这个不是 X，是 Y”这类修正时，intent=memory_correction，timeRange.status=not_required，并填写 correction。不要编造时间范围；缺少关键信息就要求澄清。",
      prompt,
    });
  const { text } = input.logger
    ? await logStage(
        input.logger,
        "llm:questionUnderstanding",
        { model: llmConfig.model, promptChars: prompt.length },
        call,
      )
    : await call();
  return parseModelJson(text, questionUnderstandingSchema, "question understanding");
}

function validateUnderstanding(understanding: QuestionUnderstanding) {
  if (understanding.activityQuestion && understanding.intent === "non_activity_chat") {
    throw new Error(
      "question understanding is inconsistent: activityQuestion with non_activity_chat",
    );
  }
  if (
    understanding.activityQuestion &&
    understanding.intent !== "memory_correction" &&
    understanding.timeRange.status !== "missing" &&
    understanding.timeRange.status !== "not_required" &&
    !understanding.timeRange.query
  ) {
    throw new Error("activity question requires timeRange.query unless clarification is needed");
  }
  if (understanding.intent === "memory_correction" && !understanding.correction) {
    throw new Error("memory_correction requires correction details");
  }
  if (
    understanding.timeRange.status === "relative" &&
    understanding.timeRange.defaultRecentDays === undefined &&
    !hasExplicitRecentDuration(understanding.timeRange.query)
  ) {
    return;
  }
}

function hasExplicitRecentDuration(query: string | undefined) {
  return typeof query === "string" && EXPLICIT_RECENT_DURATION_RE.test(query);
}

function needsRelativeRangeClarification(understanding: QuestionUnderstanding) {
  return (
    understanding.activityQuestion &&
    understanding.intent !== "memory_correction" &&
    understanding.timeRange.status === "relative" &&
    understanding.timeRange.defaultRecentDays === undefined &&
    !hasExplicitRecentDuration(understanding.timeRange.query)
  );
}

function relativeRangeClarification() {
  return "你想看哪个时间范围？例如最近7天、最近30天、本周，或一个明确日期范围。";
}

function needsIntentClarification(understanding: QuestionUnderstanding) {
  return (
    !understanding.activityQuestion &&
    understanding.intent !== "non_activity_chat" &&
    understanding.intent !== "memory_correction"
  );
}

function intentClarification() {
  return "我理解这不是一个需要查询活动数据的问题。你是想把这段作为项目记忆修正记录，还是想让我基于它重新分析项目进展？";
}

function buildInitialProbeCalls(understanding: QuestionUnderstanding): EvidenceToolCall[] {
  if (understanding.intent === "memory_correction") {
    if (!understanding.correction) throw new Error("memory_correction requires correction details");
    return [
      {
        id: "apply_user_correction",
        toolName: "applyUserCorrection",
        input: {
          incorrect_alias: understanding.correction.incorrectAlias,
          correct_project_name: understanding.correction.correctProjectName,
          correction_text: understanding.correction.correctionText,
        },
        purpose: "记录用户确认的项目别名/归属修正，后续分类优先使用 confirmed alias。",
      },
    ];
  }
  if (!understanding.timeRange.query) {
    throw new Error("cannot build initial probe without timeRange.query");
  }
  const rangeInput: Record<string, unknown> = { question: understanding.timeRange.query };
  if (understanding.timeRange.defaultRecentDays !== undefined) {
    rangeInput.default_recent_days = understanding.timeRange.defaultRecentDays;
  }
  const resolveRangeCall: EvidenceToolCall = {
    id: "resolve_range",
    toolName: "resolve_time_range",
    input: rangeInput,
    purpose: "解析用户问题对应的本地时间范围并读取数据覆盖。",
  };

  const memoryCalls = buildInitialMemoryCalls(understanding);
  if (memoryCalls.length > 0) {
    return [resolveRangeCall, ...memoryCalls];
  }

  return [
    resolveRangeCall,
    {
      id: "profile",
      toolName: "get_activity_profile",
      input: { range_id: "$calls.resolve_range.range_id" },
      purpose: "确认该时间范围内的原始事件、交互和截图数量。",
    },
    {
      id: "top_windows",
      toolName: "get_top_windows",
      input: { range_id: "$calls.resolve_range.range_id", limit: 30 },
      purpose: "获取主要应用、窗口和持续时间分布。",
    },
    {
      id: "timeline_probe",
      toolName: "get_timeline",
      input: {
        range_id: "$calls.resolve_range.range_id",
        limit: 40,
        min_duration_seconds: 10,
        keywords: understanding.target.keywords,
      },
      purpose: "获取轻量时间线，供下一轮判断还需要哪些证据。",
    },
  ];
}

function buildInitialMemoryCalls(understanding: QuestionUnderstanding): EvidenceToolCall[] {
  if (understanding.intent === "daily_report") {
    return [
      {
        id: "daily_memory",
        toolName: "getDailyMemory",
        input: { range_id: "$calls.resolve_range.range_id" },
        purpose: "先读取该日期的 daily memory；如果没有命中，再由后续证据循环回查原始数据。",
      },
    ];
  }

  if (understanding.intent === "project_progress" || understanding.intent === "task_review") {
    const query = memoryQueryFromTarget(understanding);
    if (!query) return [];
    return [
      {
        id: "project_memory",
        toolName: "getProjectMemory",
        input: { query, range_id: "$calls.resolve_range.range_id" },
        purpose: "先按项目名/别名读取长期项目记忆和项目更新。",
      },
    ];
  }

  return [];
}

function memoryQueryFromTarget(understanding: QuestionUnderstanding) {
  return (
    understanding.target.project ||
    understanding.target.topic ||
    understanding.target.keywords.find((item) => item.trim().length > 0) ||
    ""
  ).trim();
}

async function decideNextEvidence(input: {
  question: string;
  context: ToolContext;
  recentConversation?: ConversationContextMessage[];
  understanding: QuestionUnderstanding;
  rounds: EvidenceRound[];
  evidence: EvidenceLedgerItem[];
  round: number;
  logger?: AgentRunLogger;
}) {
  const llmConfig = getLlmConfig();
  const tools = Object.values(createTools(input.context).tools).map(describeToolForPrompt);
  const prompt = JSON.stringify({
    question: input.question,
    recentConversation: buildConversationContext(input.recentConversation ?? []),
    understanding: input.understanding,
    round: input.round,
    maxRounds: MAX_EVIDENCE_ROUNDS,
    availableTools: tools,
    evidenceLedger: input.evidence,
    requiredJsonShape: {
      status: "need_more_evidence | ready_to_answer | need_clarification | failed",
      reasoning: "string, required. Do not use reason.",
      nextToolCalls:
        "array, required. Empty unless status is need_more_evidence. Each item requires id, toolName, input, purpose.",
      clarificationQuestion: "optional string, only for need_clarification",
      failureReason: "optional string, required for failed",
      answerPlan: "string[]",
    },
    validNeedMoreEvidenceExample: {
      status: "need_more_evidence",
      reasoning: "已有时间线不足以判断浏览器和开发上下文，需要继续取证。",
      nextToolCalls: [
        {
          id: "dev_context",
          toolName: "getDevContext",
          input: { range_id: "range_1", query: "", limit: 50 },
          purpose: "提取开发工具窗口和仓库上下文。",
        },
      ],
      answerPlan: [],
    },
    validReadyExample: {
      status: "ready_to_answer",
      reasoning: "数据覆盖、时间线、窗口和证据样本已足够回答。",
      nextToolCalls: [],
      answerPlan: ["总结主要工作", "说明证据和不确定性"],
    },
    instructions: [
      "根据已有真实工具结果决定下一步。",
      "如果已有 getProjectMemory/getTaskMemory/getDailyMemory 结果 matched=true 且包含足够 updates/evidenceRefs，优先基于 memory 回答。",
      "如果 memory 工具 matched=false、updates 为空或 evidenceRefs 不足，必须继续调用 timeline/browser/dev/OCR/screenshot 等原始证据工具补证据。",
      "如果证据足够，status=ready_to_answer。",
      "如果还缺证据，status=need_more_evidence，并给 1-4 个 nextToolCalls。",
      "nextToolCalls 只能使用 availableTools 中的工具名。",
      "每个 nextToolCalls item 必须有稳定唯一 id，例如 dev_context、browser_context、evidence_samples。",
      "必须复用已有工具结果里的 range_id/timeline_id/source_id，不能编造 ID。",
      "不要重复调用完全相同的工具和参数。",
      "字段名必须严格使用 reasoning，不要使用 reason。",
      "如果缺少用户信息，status=need_clarification。",
      "如果数据矛盾或不足以继续，status=failed 并说明 failureReason。",
    ],
  });
  const call = () =>
    generateText({
      model: getModel(undefined, llmConfig),
      maxOutputTokens: 1600,
      timeout: getLlmTimeout(llmConfig),
      ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
      system:
        "你是证据获取控制器。只输出一个可被 JSON.parse 解析的 JSON 对象，不要 Markdown，不要代码块。根对象只能使用这些字段：status、reasoning、nextToolCalls、clarificationQuestion、failureReason、answerPlan。你不能写最终答案，只能决定是否继续取证以及调用哪些工具。",
      prompt,
    });
  const { text } = input.logger
    ? await logStage(
        input.logger,
        "llm:evidenceDecision",
        {
          model: llmConfig.model,
          round: input.round,
          evidenceItems: input.evidence.length,
          promptChars: prompt.length,
        },
        call,
      )
    : await call();
  return parseModelJson(text, evidenceDecisionSchema, "evidence decision");
}

function validateDecision(decision: EvidenceDecision, tools: Record<string, ToolDefinition>) {
  if (decision.status === "need_more_evidence") {
    if (decision.nextToolCalls.length === 0) {
      throw new Error("need_more_evidence decision requires nextToolCalls");
    }
    if (decision.nextToolCalls.length > MAX_TOOL_CALLS_PER_ROUND) {
      throw new Error(
        `too many tool calls in one round: ${decision.nextToolCalls.length} > ${MAX_TOOL_CALLS_PER_ROUND}`,
      );
    }
  } else if (decision.nextToolCalls.length > 0) {
    throw new Error(`${decision.status} decision must not include nextToolCalls`);
  }

  const ids = new Set<string>();
  for (const call of decision.nextToolCalls) {
    if (ids.has(call.id)) throw new Error(`duplicate tool call id in decision: ${call.id}`);
    ids.add(call.id);
    const tool = tools[call.toolName];
    if (!tool) throw new Error(`unsupported tool requested by evidence decision: ${call.toolName}`);
    validateToolInput(tool, call.input);
  }
}

async function executeToolCalls(input: {
  round: number;
  calls: EvidenceToolCall[];
  context: ToolContext;
  callbacks?: EvidenceLoopCallbacks;
  executedKeys: Set<string>;
  priorEvidence: EvidenceLedgerItem[];
}) {
  const { tools, handlers } = createTools(input.context);
  const localOutputs = new Map<string, Record<string, unknown>>();
  const items: EvidenceLedgerItem[] = [];

  for (const call of input.calls) {
    const tool = tools[call.toolName];
    if (!tool) throw new Error(`unsupported tool: ${call.toolName}`);
    const resolvedInput = resolveToolInput(call.input, localOutputs, [
      ...input.priorEvidence,
      ...items,
    ]);
    validateToolInput(tool, resolvedInput);
    const key = `${call.toolName}:${stableJson(resolvedInput)}`;
    if (input.executedKeys.has(key)) {
      throw new Error(`duplicate tool call requested: ${key}`);
    }
    input.executedKeys.add(key);

    const executableCall = { ...call, input: resolvedInput };
    await input.callbacks?.onToolStart?.(executableCall);
    const output = await handlers[call.toolName](resolvedInput);
    if (typeof output.error === "string") {
      throw new Error(`${call.toolName} failed: ${output.error}`);
    }
    localOutputs.set(call.id, output);
    const item = createEvidenceItem(input.round, executableCall, output);
    items.push(item);
    await input.callbacks?.onToolFinish?.(item);
  }

  return items;
}

function validateToolInput(tool: ToolDefinition, input: Record<string, unknown>) {
  for (const key of tool.parameters.required ?? []) {
    const value = input[key];
    if (value === undefined || value === null || value === "") {
      throw new Error(`${tool.name} requires input.${key}`);
    }
    if (Array.isArray(value) && value.length === 0) {
      throw new Error(`${tool.name} requires non-empty input.${key}`);
    }
  }
}

function resolveToolInput(
  raw: Record<string, unknown>,
  localOutputs: Map<string, Record<string, unknown>>,
  evidence: EvidenceLedgerItem[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, resolveValue(value, localOutputs, evidence)]),
  );
}

function resolveValue(
  value: unknown,
  localOutputs: Map<string, Record<string, unknown>>,
  evidence: EvidenceLedgerItem[],
): unknown {
  if (typeof value === "string" && value.startsWith("$calls.")) {
    return resolveCallRef(value, localOutputs, evidence);
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveValue(item, localOutputs, evidence));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolveValue(item, localOutputs, evidence)]),
    );
  }
  return value;
}

function resolveCallRef(
  ref: string,
  localOutputs: Map<string, Record<string, unknown>>,
  evidence: EvidenceLedgerItem[],
) {
  const [, callId, ...path] = ref.match(/^\$calls\.([^.]+)\.(.+)$/) ?? [];
  if (!callId || path.length === 0) {
    throw new Error(`invalid call reference: ${ref}`);
  }
  const keys = path.join(".").split(".");
  let value: unknown =
    localOutputs.get(callId) ?? evidence.find((item) => item.toolCallId === callId)?.data;
  if (value === undefined) {
    throw new Error(`unknown call reference: ${ref}`);
  }
  for (const key of keys) {
    if (!value || typeof value !== "object" || !(key in value)) {
      throw new Error(`missing path in call reference: ${ref}`);
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function createEvidenceItem(
  round: number,
  call: EvidenceToolCall,
  output: Record<string, unknown>,
): EvidenceLedgerItem {
  const compact = compactValue(output, 0);
  return {
    id: `evidence_${round}_${call.id}`,
    round,
    toolCallId: call.id,
    toolName: call.toolName,
    purpose: call.purpose,
    input: call.input,
    summary: summarizeEvidence(call.toolName, compact),
    data: compact,
  };
}

function summarizeEvidence(toolName: string, data: unknown) {
  if (!data || typeof data !== "object") return `${toolName}: ${String(data)}`;
  const record = data as Record<string, unknown>;
  const parts = Object.entries(record).map(([key, value]) => {
    if (Array.isArray(value)) return `${key}[${value.length}]`;
    if (value && typeof value === "object" && "count" in value) {
      return `${key}[${String((value as Record<string, unknown>).count)}]`;
    }
    return `${key}=${String(value).slice(0, 80)}`;
  });
  return `${toolName}: ${parts.join(", ")}`;
}

function compactValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 800 ? `${value.slice(0, 800)}...` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return {
      count: value.length,
      sample: value.slice(0, 6).map((item) => compactValue(item, depth + 1)),
    };
  }
  if (depth >= 4) return "[object]";
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 20)
      .map(([key, item]) => [key, compactValue(item, depth + 1)]),
  );
}

function toPromptEvidenceItem(item: EvidenceLedgerItem) {
  return {
    id: item.id,
    round: item.round,
    toolCallId: item.toolCallId,
    toolName: item.toolName,
    purpose: item.purpose,
    input: item.input,
    summary: item.summary,
    data: compactForPrompt(item.data, 0),
  };
}

function compactForPrompt(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return {
      count: value.length,
      sample: value.slice(0, 4).map((item) => compactForPrompt(item, depth + 1)),
    };
  }
  if (depth >= 3) return "[object]";
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 14)
      .map(([key, item]) => [key, compactForPrompt(item, depth + 1)]),
  );
}

async function synthesizeEvidenceAnswer(input: {
  question: string;
  recentConversation?: ConversationContextMessage[];
  understanding: QuestionUnderstanding;
  rounds: EvidenceRound[];
  evidence: EvidenceLedgerItem[];
  finalDecision: EvidenceDecision;
  logger?: AgentRunLogger;
}) {
  const llmConfig = getLlmConfig();
  const prompt = JSON.stringify({
    question: input.question,
    recentConversation: buildConversationContext(input.recentConversation ?? []),
    understanding: input.understanding,
    finalDecision: input.finalDecision,
    evidencePack: input.evidence.map(toPromptEvidenceItem),
    roundDecisions: input.rounds.map((round) => ({
      round: round.round,
      status: round.decision.status,
      reasoning: round.decision.reasoning,
      toolCalls: round.decision.nextToolCalls.map((call) => ({
        id: call.id,
        toolName: call.toolName,
        purpose: call.purpose,
      })),
    })),
    instructions: [
      "只根据 evidencePack 和对话上下文写最终中文 Markdown。",
      "不要编造未在 evidencePack 中出现的事实。",
      "如果使用了 memory 工具结果，回答中要区分长期记忆结论和关键证据来源。",
      "重要结论必须在句子中自然提到证据来源，例如工具名、时间段、窗口标题、OCR 文本或数据覆盖。",
      "证据不足时直接说明不足和缺口，不要给空泛建议。",
      "不要向用户提到 evidencePack、证据包、roundDecisions 等内部实现名；需要说明限制时，用“可用数据/工具结果/截图样本”这类用户可理解的说法。",
    ],
  });
  const call = () =>
    generateText({
      model: getModel(undefined, llmConfig),
      maxOutputTokens: 2200,
      timeout: getLlmTimeout(llmConfig),
      ...(supportsTemperature(llmConfig) ? { temperature: 0.2 } : {}),
      system:
        "你是个人电脑活动分析系统的最终回答生成器。回答必须真实基于已提供证据包，不允许模板化空话或预制答案。",
      prompt,
    });
  const { text } = input.logger
    ? await logStage(
        input.logger,
        "llm:evidenceSynthesis",
        {
          model: llmConfig.model,
          promptChars: prompt.length,
          evidenceItems: input.evidence.length,
        },
        call,
      )
    : await call();
  const content = text.trim();
  if (!content) throw new Error("evidence synthesizer returned empty content");

  if (input.understanding.intent === "non_activity_chat") {
    return {
      content,
      sections: [],
      majorClaims: [],
      assumptionsShown: [],
    };
  }

  return extractEvidenceClaims({
    ...input,
    content,
  });
}

async function extractEvidenceClaims(input: {
  question: string;
  understanding: QuestionUnderstanding;
  evidence: EvidenceLedgerItem[];
  content: string;
  logger?: AgentRunLogger;
}) {
  const llmConfig = getLlmConfig();
  const prompt = JSON.stringify({
    question: input.question,
    understanding: input.understanding,
    finalMarkdown: input.content,
    requiredContent: input.content,
    allowedCallIds: input.evidence.map((item) => item.toolCallId),
    evidenceRefs: input.evidence.map((item) => ({
      id: item.id,
      toolCallId: item.toolCallId,
      toolName: item.toolName,
      summary: item.summary,
    })),
    instructions:
      "返回 JSON。content 必须和 requiredContent 完全一致。majorClaims 只列最终回答中的主要事实结论；sourceCallIds 只能来自 allowedCallIds。",
  });
  const call = () =>
    generateText({
      model: getModel(undefined, llmConfig),
      maxOutputTokens: 1600,
      timeout: getLlmTimeout(llmConfig),
      ...(supportsTemperature(llmConfig) ? { temperature: 0 } : {}),
      system:
        "你是活动分析回答的证据标注器。只输出一个可被 JSON.parse 解析的 JSON 对象，不要 Markdown，不要代码块。不要改写回答，不要新增结论，只抽取主要结论和来源工具调用。",
      prompt,
    });
  const { text } = input.logger
    ? await logStage(
        input.logger,
        "llm:evidenceClaimExtraction",
        {
          model: llmConfig.model,
          promptChars: prompt.length,
          answerChars: input.content.length,
        },
        call,
      )
    : await call();
  const parsed = parseModelJson(text, evidenceClaimDraftSchema, "evidence claim extraction");
  if (parsed.content.trim() !== input.content) {
    throw new Error("Evidence claim extractor changed synthesized answer content");
  }
  const allowed = new Set(input.evidence.map((item) => item.toolCallId));
  const invalid = parsed.majorClaims.flatMap((claim) =>
    claim.sourceCallIds.filter((callId) => !allowed.has(callId)),
  );
  if (invalid.length > 0) {
    throw new Error(
      `Evidence claim extractor returned unknown sourceCallIds: ${invalid.join(", ")}`,
    );
  }
  return finalAnswerDraftSchema.parse({
    content: parsed.content,
    sections: parsed.sections,
    majorClaims: parsed.majorClaims.map((claim) => ({
      claim: claim.claim,
      sourceStepIds: claim.sourceCallIds,
      evidenceRefs: claim.evidenceRefs,
      uncertainty: claim.uncertainty,
    })),
    assumptionsShown: parsed.assumptionsShown,
  });
}

async function verifyEvidenceAnswer(input: {
  draft: FinalAnswerDraft;
  evidence: EvidenceLedgerItem[];
}) {
  const evidenceIds = new Set(input.evidence.map((item) => item.toolCallId));
  const claimChecks = input.draft.majorClaims.map((claim) => {
    const hasEvidence = claim.sourceStepIds.some((stepId) => evidenceIds.has(stepId));
    if (hasEvidence) {
      return {
        claim: claim.claim,
        status: "supported" as const,
        supportType: "activity_data" as const,
        supportSummary: "结论可追溯到证据循环中的真实工具调用。",
      };
    }
    if (claim.uncertainty !== "none") {
      return {
        claim: claim.claim,
        status: "uncertain_ok" as const,
        supportType: "uncertain_marked" as const,
        supportSummary: "结论缺少直接工具来源，但已标注不确定性。",
      };
    }
    return {
      claim: claim.claim,
      status: "unsupported" as const,
      supportType: "unsupported" as const,
      supportSummary: "结论没有绑定任何证据循环工具调用。",
    };
  });

  const warnings: string[] = [];
  if (input.evidence.length > 0 && input.draft.majorClaims.length === 0) {
    warnings.push("活动类回答没有抽取到可检查的主要结论。");
  }
  const unsupported = claimChecks.filter((check) => check.status === "unsupported");
  if (unsupported.length > 0) {
    warnings.push(`存在 ${unsupported.length} 个主要结论缺少证据支撑。`);
  }
  return {
    status:
      warnings.length > 0 || unsupported.length > 0 ? ("failed" as const) : ("passed" as const),
    claimChecks,
    warnings,
    requiredRevision: warnings.length > 0 || unsupported.length > 0,
  };
}

function clarificationResult(
  _question: string,
  understanding: QuestionUnderstanding,
  clarificationQuestion: string,
  rounds: EvidenceRound[] = [],
  evidence: EvidenceLedgerItem[] = [],
): EvidenceLoopResult {
  return {
    understanding,
    rounds,
    evidence,
    draft: {
      content: clarificationQuestion,
      sections: [],
      majorClaims: [],
      assumptionsShown: [],
    },
    verification: { status: "passed", claimChecks: [], warnings: [], requiredRevision: false },
    toolCallsCount: evidence.length,
  };
}

function requiredClarification(
  source: { clarificationQuestion?: string },
  context: string,
): string {
  if (!source.clarificationQuestion?.trim()) {
    throw new Error(`${context} but clarificationQuestion is missing`);
  }
  return source.clarificationQuestion.trim();
}

function requiredFailureReason(decision: EvidenceDecision) {
  if (!decision.failureReason?.trim()) {
    throw new Error("failed evidence decision requires failureReason");
  }
  return decision.failureReason.trim();
}

function describeToolForPrompt(tool: ToolDefinition) {
  return {
    name: tool.name,
    description: tool.description,
    requiredInputs: tool.parameters.required,
    inputs: tool.parameters.properties,
  };
}

function stableJson(value: unknown): string {
  if (!value || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(",")}}`;
}

function parseModelJson<S extends z.ZodTypeAny>(
  text: string,
  schema: S,
  label: string,
): z.infer<S> {
  const trimmed = text.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error(
      `LLM returned invalid JSON for ${label}: ${
        error instanceof Error ? error.message : String(error)
      }. Raw response: ${trimmed.slice(0, 800)}`,
    );
  }
  try {
    return schema.parse(parsed);
  } catch (error) {
    throw new Error(
      `LLM JSON failed schema validation for ${label}: ${
        error instanceof Error ? error.message : String(error)
      }. Raw JSON: ${trimmed.slice(0, 800)}`,
    );
  }
}
