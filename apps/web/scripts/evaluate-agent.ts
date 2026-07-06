import { buildExecutablePlan, executePlan } from "../lib/ai/executor";
import { DEFAULT_ANALYSIS_PERMISSIONS } from "../lib/ai/llm-config";
import type { RouteType } from "../lib/ai/plan-schema";
import { createPlan } from "../lib/ai/planner";
import { synthesizeAnswer } from "../lib/ai/synthesizer";
import { verifyAnswer } from "../lib/ai/verifier";
import { ActivityRepository, initDatabase } from "../lib/repository";
import { loadProjectEnvConfig, requireExistingDirectoryEnv } from "../lib/runtime-config";
import type { ToolContext } from "../types/tools";

loadProjectEnvConfig();

interface EvaluationCase {
  id: string;
  question: string;
  expectedRouteType: RouteType;
  expectedRecipeId?: string;
  expectedNeedsClarification?: boolean;
  expectedData?: {
    start: string;
    end: string;
    minRawEvents: number;
    minFrames?: number;
  };
}

const evaluationCases: EvaluationCase[] = [
  {
    id: "quick-main-apps",
    question: "2026-06-16 主要用了哪些应用？",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
    expectedData: {
      start: "2026-06-16T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
    },
  },
  {
    id: "quick-code-activity",
    question: "2026-06-16 下午我在 Code 里做了什么？",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
    expectedData: {
      start: "2026-06-16T12:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
    },
  },
  {
    id: "daily-report",
    question: "生成 2026-06-16 的日报",
    expectedRouteType: "recipe",
    expectedRecipeId: "daily_report",
    expectedData: {
      start: "2026-06-16T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
  },
  {
    id: "weekly-report",
    question: "生成 2026-06-15 到 2026-06-18 的周报",
    expectedRouteType: "recipe",
    expectedRecipeId: "weekly_report",
    expectedData: {
      start: "2026-06-15T00:00:00",
      end: "2026-06-18T23:59:59",
      minRawEvents: 1000,
      minFrames: 100,
    },
  },
  {
    id: "project-progress",
    question: "总结 2026-06-09 到 2026-06-16 activity_collector 的项目进展",
    expectedRouteType: "recipe",
    expectedRecipeId: "project_progress",
    expectedData: {
      start: "2026-06-09T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 1000,
      minFrames: 100,
    },
  },
  {
    id: "task-review",
    question: "2026-06-16 有哪些可能没完成的事情？",
    expectedRouteType: "recipe",
    expectedRecipeId: "task_review",
    expectedData: {
      start: "2026-06-16T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
    },
  },
  {
    id: "focus-review",
    question: "复盘一下 2026-06-16 下午的专注情况和上下文切换",
    expectedRouteType: "recipe",
    expectedRecipeId: "focus_review",
    expectedData: {
      start: "2026-06-16T12:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
    },
  },
  {
    id: "work-session-review",
    question: "复盘 2026-06-16 下午 activity_collector 的工作过程",
    expectedRouteType: "recipe",
    expectedRecipeId: "work_session_review",
    expectedData: {
      start: "2026-06-16T12:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
  },
  {
    id: "project-clarification",
    question: "总结最近一周这个项目的进展",
    expectedRouteType: "recipe",
    expectedRecipeId: "project_progress",
    expectedNeedsClarification: true,
  },
  {
    id: "capability-question",
    question: "你能做什么？",
    expectedRouteType: "direct_answer",
  },
];

function selectedCases(): EvaluationCase[] {
  const caseFlag = process.argv.find((arg) => arg.startsWith("--case="));
  if (!caseFlag) return evaluationCases;

  const requestedIds = new Set(
    caseFlag
      .slice("--case=".length)
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const cases = evaluationCases.filter((testCase) => requestedIds.has(testCase.id));
  if (cases.length !== requestedIds.size) {
    const known = evaluationCases.map((testCase) => testCase.id).join(", ");
    throw new Error(
      `unknown evaluation case. requested=${Array.from(requestedIds).join(", ")} known=${known}`,
    );
  }
  return cases;
}

function createContext(): ToolContext {
  return {
    db: initDatabase(),
    captureRoot: requireExistingDirectoryEnv("CAPTURE_ROOT"),
    permissions: DEFAULT_ANALYSIS_PERMISSIONS,
    now: new Date("2026-07-04T20:30:00+08:00"),
    ranges: new Map(),
    profiles: new Map(),
    timelines: new Map(),
  };
}

function assertEqual(actual: unknown, expected: unknown, label: string) {
  if (actual !== expected) {
    throw new Error(`${label} mismatch: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function assertNonEmptyAnswer(content: string) {
  if (content.trim().length < 20) {
    throw new Error(`synthesized answer is too short: ${JSON.stringify(content)}`);
  }
}

function parseLocalDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`invalid local date time in evaluation case: ${value}`);
  }
  return date;
}

function assertLocalDataAvailable(testCase: EvaluationCase, context: ToolContext) {
  if (!testCase.expectedData) return;

  const repository = new ActivityRepository(context.db);
  const profile = repository.profile({
    start: parseLocalDateTime(testCase.expectedData.start),
    end: parseLocalDateTime(testCase.expectedData.end),
    label: testCase.id,
  });

  console.log(
    "DATA_PREFLIGHT",
    JSON.stringify({
      rawEvents: profile.rawEvents,
      frames: profile.frames,
      dataStart: profile.start?.toISOString(),
      dataEnd: profile.end?.toISOString(),
    }),
  );

  if (profile.rawEvents < testCase.expectedData.minRawEvents) {
    throw new Error(
      `local data preflight failed for ${testCase.id}: rawEvents ${profile.rawEvents} < ${testCase.expectedData.minRawEvents}`,
    );
  }

  if (
    testCase.expectedData.minFrames !== undefined &&
    profile.frames < testCase.expectedData.minFrames
  ) {
    throw new Error(
      `local data preflight failed for ${testCase.id}: frames ${profile.frames} < ${testCase.expectedData.minFrames}`,
    );
  }
}

async function evaluateCase(testCase: EvaluationCase) {
  const context = createContext();

  console.log(`\n=== ${testCase.id} ===`);
  console.log(`QUESTION ${testCase.question}`);
  assertLocalDataAvailable(testCase, context);

  const planning = await createPlan(testCase.question, context, []);
  console.log(
    "PLAN",
    JSON.stringify(
      {
        intent: planning.intent,
        routeType: planning.routeType,
        recipeId: planning.recipeId,
        needsClarification: planning.needsClarification,
        timeRangeHint: planning.timeRangeHint,
        target: planning.target,
      },
      null,
      2,
    ),
  );
  assertEqual(planning.routeType, testCase.expectedRouteType, "routeType");
  if (testCase.expectedRecipeId) {
    assertEqual(planning.recipeId, testCase.expectedRecipeId, "recipeId");
  }
  if (testCase.expectedNeedsClarification !== undefined) {
    assertEqual(
      planning.needsClarification,
      testCase.expectedNeedsClarification,
      "needsClarification",
    );
  }

  const executablePlan = buildExecutablePlan(planning, context);
  console.log(
    "STEPS",
    executablePlan.steps.map((step) => `${step.id}:${step.capability}`).join(", ") || "(none)",
  );

  if (executablePlan.validationStatus === "needs_clarification") {
    const execution = {
      id: `eval-${testCase.id}`,
      planId: executablePlan.id,
      status: "skipped" as const,
      stepResults: [],
      evidence: [],
      warnings: executablePlan.validationErrors,
    };
    const draft = await synthesizeAnswer({
      question: testCase.question,
      planning,
      executablePlan,
      execution,
    });
    assertNonEmptyAnswer(draft.content);
    console.log("ANSWER_PREVIEW", draft.content.replace(/\s+/g, " ").slice(0, 700));
    return;
  }

  if (executablePlan.validationStatus !== "valid") {
    throw new Error(
      `plan validation failed: ${executablePlan.validationStatus} ${executablePlan.validationErrors.join("; ")}`,
    );
  }

  const execution = await executePlan(executablePlan, context, {
    onStepStart: (step) =>
      console.log("STEP_START", step.id, step.capability, JSON.stringify(step.input)),
    onStepFinish: (result) =>
      console.log(
        "STEP_FINISH",
        result.stepId,
        result.status,
        JSON.stringify(result.outputSummary).slice(0, 260),
      ),
  });

  console.log(
    "EXECUTION",
    JSON.stringify(
      {
        status: execution.status,
        coverage: execution.dataCoverage,
        warnings: execution.warnings,
      },
      null,
      2,
    ),
  );
  if (execution.status === "failed") {
    throw new Error(`execution failed for ${testCase.id}`);
  }

  const draft = await synthesizeAnswer({
    question: testCase.question,
    planning,
    executablePlan,
    execution,
  });
  assertNonEmptyAnswer(draft.content);

  const verification = verifyAnswer({ draft, execution, planning });
  console.log(
    "VERIFY",
    JSON.stringify(
      {
        status: verification.status,
        requiredRevision: verification.requiredRevision,
        warnings: verification.warnings,
      },
      null,
      2,
    ),
  );
  if (verification.requiredRevision) {
    throw new Error(`verification requires revision for ${testCase.id}`);
  }

  console.log("ANSWER_PREVIEW", draft.content.replace(/\s+/g, " ").slice(0, 700));
}

async function main() {
  const cases = selectedCases();
  console.log(`Agent evaluation cases: ${cases.length}`);
  for (const testCase of cases) {
    await evaluateCase(testCase);
  }
  console.log("\nAgent evaluation completed.");
}

main().catch((error) => {
  console.error("AGENT_EVALUATION_FAILED");
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
