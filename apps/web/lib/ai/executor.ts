import { nanoid } from "nanoid";
import { createTools } from "@/lib/tools";
import type { ToolContext } from "@/types/tools";
import {
  collectExecutionWarnings,
  executionStatus,
  summarizeToolOutput,
} from "./execution-summary";
import type {
  ExecutablePlan,
  ExecutableStep,
  ExecutionResult,
  ExecutionStepResult,
  PlanningResult,
} from "./plan-schema";
import { getRecipe } from "./recipes";

export function buildExecutablePlan(
  planning: PlanningResult,
  context: ToolContext,
): ExecutablePlan {
  if (planning.needsClarification) {
    return invalidPlan(planning, "needs_clarification", [
      planning.clarificationQuestion || "需要澄清问题",
    ]);
  }

  if (planning.routeType === "direct_answer") {
    return {
      id: nanoid(),
      source: planning,
      routeType: planning.routeType,
      resolvedParameters: {
        timeRangeHint: planning.timeRangeHint,
        defaultRecentDays: defaultRecentDaysFor(planning),
        target: planning.target,
        outputStyle: planning.outputStyle,
      },
      assumptions: planning.assumptions,
      steps: [],
      validationStatus: "valid",
      validationErrors: [],
    };
  }

  const allowed = new Set(Object.keys(createTools(context).tools));
  const steps = planning.routeType === "custom" ? customSteps(planning) : recipeSteps(planning);
  const invalidCapabilities = steps.filter((step) => !allowed.has(step.capability));

  if (invalidCapabilities.length > 0) {
    return invalidPlan(
      planning,
      "invalid",
      invalidCapabilities.map((step) => `unsupported capability: ${step.capability}`),
    );
  }

  return {
    id: nanoid(),
    source: planning,
    routeType: planning.routeType,
    resolvedParameters: {
      timeRangeHint: planning.timeRangeHint,
      defaultRecentDays: defaultRecentDaysFor(planning),
      target: planning.target,
      outputStyle: planning.outputStyle,
    },
    assumptions: planning.assumptions,
    steps,
    validationStatus: "valid",
    validationErrors: [],
  };
}

function invalidPlan(
  planning: PlanningResult,
  status: "invalid" | "needs_clarification",
  errors: string[],
): ExecutablePlan {
  return {
    id: nanoid(),
    source: planning,
    routeType: planning.routeType,
    resolvedParameters: {
      timeRangeHint: planning.timeRangeHint,
      defaultRecentDays: defaultRecentDaysFor(planning),
      target: planning.target,
      outputStyle: planning.outputStyle,
    },
    assumptions: planning.assumptions,
    steps: [],
    validationStatus: status,
    validationErrors: errors,
  };
}

function recipeSteps(planning: PlanningResult): ExecutableStep[] {
  const recipe = getRecipe(planning.recipeId);
  if (!recipe) {
    throw new Error(`unknown recipeId: ${planning.recipeId ?? "(missing)"}`);
  }
  return recipe.steps.map((step) => ({
    id: step.id,
    capability: step.capability,
    input: step.input,
    required: step.required,
    reason: step.reason,
    onFailure: recipe.failurePolicy,
  }));
}

function customSteps(planning: PlanningResult): ExecutableStep[] {
  const resolveRangeStepId =
    planning.customPlan?.find((step) => step.capability === "resolve_time_range")?.id ??
    "resolve_range";
  return (planning.customPlan ?? []).map((step) => ({
    id: step.id,
    capability: step.capability,
    input: customStepInput(step, resolveRangeStepId),
    inputRefs: Object.fromEntries(step.inputFrom.map((input) => [input, input])),
    required: step.required,
    reason: step.reason,
    onFailure: "stop_with_error",
  }));
}

function customStepInput(
  step: NonNullable<PlanningResult["customPlan"]>[number],
  resolveRangeStepId: string,
) {
  if (step.capability === "resolve_time_range") {
    return { question: "$question", default_recent_days: "$defaultRecentDays" };
  }
  if (needsResolvedRange(step)) {
    return {
      ...(step.limits ?? {}),
      range_id: `$steps.${resolveRangeStepId}.range_id`,
    };
  }
  return step.limits ?? {};
}

function needsResolvedRange(step: NonNullable<PlanningResult["customPlan"]>[number]) {
  if (step.inputFrom.some((input) => /range|time/i.test(input))) return true;
  return [
    "get_activity_profile",
    "get_timeline",
    "get_top_windows",
    "search_topic",
    "get_evidence",
    "getBrowserContext",
    "getDevContext",
    "clusterTimeline",
    "detectOpenTasks",
    "analyzeFocusTime",
    "reconstructWorkSession",
    "generateDailyReport",
    "generateProjectProgress",
    "generateBlogDraft",
    "generateTaskReview",
  ].includes(step.capability);
}

function defaultRecentDaysFor(planning: PlanningResult) {
  if (planning.timeRangeHint?.includes("今天") || planning.timeRangeHint?.includes("昨天"))
    return 7;
  if (planning.timeRangeHint?.includes("三天") || planning.timeRangeHint?.includes("3 天"))
    return 3;
  return 7;
}

export interface ExecutePlanCallbacks {
  onStepStart?: (step: ExecutableStep) => void | Promise<void>;
  onStepFinish?: (result: ExecutionStepResult) => void | Promise<void>;
}

export async function executePlan(
  plan: ExecutablePlan,
  context: ToolContext,
  callbacks: ExecutePlanCallbacks = {},
): Promise<ExecutionResult> {
  if (plan.validationStatus !== "valid") {
    return {
      id: nanoid(),
      planId: plan.id,
      status: "failed",
      stepResults: [],
      evidence: [],
      warnings: plan.validationErrors,
    };
  }

  if (plan.routeType === "direct_answer") {
    return {
      id: nanoid(),
      planId: plan.id,
      status: "skipped",
      stepResults: [],
      evidence: [],
      warnings: [],
    };
  }

  const { handlers } = createTools(context);
  const stepOutputs = new Map<string, Record<string, unknown>>();
  const stepResults: ExecutionStepResult[] = [];

  for (const step of plan.steps) {
    const started = Date.now();
    const input = hydrateMissingRangeRef(resolveInput(step.input, plan, stepOutputs), stepOutputs);
    const executableStep = { ...step, input };
    await callbacks.onStepStart?.(executableStep);
    try {
      const handler = handlers[step.capability];
      if (!handler) throw new Error(`unsupported capability: ${step.capability}`);
      const output = await handler(input);
      const hasError = typeof output.error === "string";
      const result: ExecutionStepResult = {
        stepId: step.id,
        capability: step.capability,
        status: hasError ? "failed" : "completed",
        inputSummary: input,
        outputSummary: summarizeToolOutput(output),
        error: hasError ? String(output.error) : undefined,
        durationMs: Date.now() - started,
      };
      stepResults.push(result);
      stepOutputs.set(step.id, output);
      await callbacks.onStepFinish?.(result);

      if (hasError) {
        throw new Error(`${step.capability} 执行失败：${output.error}`);
      }
    } catch (error) {
      const lastResult = stepResults.at(-1);
      if (lastResult?.stepId === step.id && lastResult.status === "failed") {
        throw error;
      }
      const result: ExecutionStepResult = {
        stepId: step.id,
        capability: step.capability,
        status: "failed",
        inputSummary: input,
        outputSummary: {},
        error: String(error),
        durationMs: Date.now() - started,
      };
      stepResults.push(result);
      await callbacks.onStepFinish?.(result);
      throw error;
    }
  }

  return {
    id: nanoid(),
    planId: plan.id,
    status: executionStatus(stepResults),
    stepResults,
    dataCoverage: extractDataCoverage(stepOutputs),
    evidence: extractEvidence(stepOutputs),
    warnings: collectExecutionWarnings(stepResults),
  };
}

function resolveInput(
  raw: Record<string, unknown>,
  plan: ExecutablePlan,
  stepOutputs: Map<string, Record<string, unknown>>,
): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") {
      input[key] = value;
      continue;
    }
    if (value === "$question") {
      input[key] = plan.source.timeRangeHint
        ? `${plan.source.timeRangeHint} ${plan.source.target?.topic ?? ""}`.trim()
        : "";
    } else if (value === "$defaultRecentDays") {
      input[key] = plan.resolvedParameters.defaultRecentDays;
    } else if (value === "$target.keywords") {
      input[key] =
        key === "keywords"
          ? (plan.source.target?.keywords ?? [])
          : plan.source.target?.keywords?.join(" ") ||
            plan.source.target?.project ||
            plan.source.target?.topic ||
            "";
    } else if (value === "$target.topic") {
      input[key] =
        plan.source.target?.topic ||
        plan.source.target?.project ||
        plan.source.target?.keywords?.join(" ") ||
        "";
    } else if (value.startsWith("$steps.")) {
      input[key] = resolveStepRef(value, stepOutputs);
    } else if (/^\d+$/.test(value)) {
      input[key] = Number(value);
    } else {
      input[key] = value;
    }
  }
  if (!input.question && raw.question === "$question")
    input.question = plan.source.timeRangeHint || "";
  return input;
}

function hydrateMissingRangeRef(
  input: Record<string, unknown>,
  stepOutputs: Map<string, Record<string, unknown>>,
) {
  if (
    Object.hasOwn(input, "range_id") &&
    (input.range_id === undefined || input.range_id === null || input.range_id === "")
  ) {
    const rangeId = findFirstScalarStepOutput("range_id", stepOutputs);
    if (rangeId) input.range_id = rangeId;
  }
  return input;
}

function findFirstScalarStepOutput(key: string, stepOutputs: Map<string, Record<string, unknown>>) {
  for (const output of stepOutputs.values()) {
    const value = output[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

function resolveStepRef(ref: string, stepOutputs: Map<string, Record<string, unknown>>) {
  const [stepId, ...path] = ref.replace("$steps.", "").split(".");
  let value: unknown = stepOutputs.get(stepId);
  if (value === undefined) {
    value = findFirstStepOutputByPath(path, stepOutputs);
  }
  for (const key of path) {
    if (value && typeof value === "object") value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function findFirstStepOutputByPath(
  path: string[],
  stepOutputs: Map<string, Record<string, unknown>>,
) {
  for (const output of stepOutputs.values()) {
    let value: unknown = output;
    for (const key of path) {
      if (value && typeof value === "object") {
        value = (value as Record<string, unknown>)[key];
      } else {
        value = undefined;
        break;
      }
    }
    if (value !== undefined) return output;
  }
  return undefined;
}

function extractDataCoverage(
  stepOutputs: Map<string, Record<string, unknown>>,
): ExecutionResult["dataCoverage"] {
  const resolveRange = stepOutputs.get("resolve_range");
  const profile = resolveRange?.profile as Record<string, unknown> | undefined;
  const coverage = profile?.data_coverage as Record<string, unknown> | undefined;
  return {
    start: typeof coverage?.start === "string" ? coverage.start : undefined,
    end: typeof coverage?.end === "string" ? coverage.end : undefined,
    label:
      typeof (resolveRange?.requested_range as Record<string, unknown> | undefined)?.label ===
      "string"
        ? String((resolveRange?.requested_range as Record<string, unknown>).label)
        : undefined,
    rawEvents: typeof profile?.raw_events === "number" ? profile.raw_events : undefined,
    interactionEvents:
      typeof profile?.interaction_events === "number" ? profile.interaction_events : undefined,
    frames: typeof profile?.frames === "number" ? profile.frames : undefined,
  };
}

function extractEvidence(
  stepOutputs: Map<string, Record<string, unknown>>,
): ExecutionResult["evidence"] {
  const evidenceOutput = stepOutputs.get("evidence");
  const evidence = Array.isArray(evidenceOutput?.evidence) ? evidenceOutput.evidence : [];
  return evidence.slice(0, 8).map((item) => {
    const record = item as Record<string, unknown>;
    return {
      type: "screenshot" as const,
      summary: String(
        record.ocr_text ||
          record.windowTitle ||
          record.window_title ||
          record.processName ||
          "截图证据",
      ),
      timeRange: typeof record.timestamp === "string" ? record.timestamp : undefined,
      thumbnailUrl: typeof record.thumbnail_url === "string" ? record.thumbnail_url : null,
    };
  });
}
