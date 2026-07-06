import { runEvidenceLoop } from "../lib/ai/evidence-loop";
import { DEFAULT_ANALYSIS_PERMISSIONS } from "../lib/ai/llm-config";
import { ActivityRepository, initDatabase } from "../lib/repository";
import { loadProjectEnvConfig, requireExistingDirectoryEnv } from "../lib/runtime-config";
import type { ToolContext } from "../types/tools";

loadProjectEnvConfig();

interface EvaluationCase {
  id: string;
  question: string;
  expectedData?: {
    start: string;
    end: string;
    minRawEvents: number;
    minFrames?: number;
  };
  minEvidenceItems: number;
  minToolCalls: number;
  requiredToolNames?: string[];
}

const evaluationCases: EvaluationCase[] = [
  {
    id: "daily-report",
    question: "生成 2026-06-16 的日报",
    expectedData: {
      start: "2026-06-16T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
    minEvidenceItems: 4,
    minToolCalls: 4,
  },
  {
    id: "project-progress",
    question: "总结 2026-06-09 到 2026-06-16 activity_collector 的项目进展",
    expectedData: {
      start: "2026-06-09T00:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 1000,
      minFrames: 100,
    },
    minEvidenceItems: 5,
    minToolCalls: 5,
  },
  {
    id: "miniapp-memory-progress",
    question: "小程序这个项目最近十天进展怎么样",
    expectedData: {
      start: "2026-06-27T00:00:00",
      end: "2026-07-06T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
    minEvidenceItems: 2,
    minToolCalls: 2,
    requiredToolNames: ["getProjectMemory"],
  },
  {
    id: "activity-memory-progress",
    question: "activity_collector 最近三天进展怎么样",
    expectedData: {
      start: "2026-07-04T00:00:00",
      end: "2026-07-06T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
    minEvidenceItems: 2,
    minToolCalls: 2,
    requiredToolNames: ["getProjectMemory"],
  },
  {
    id: "sub2api-memory-progress",
    question: "Sub2API 最近三天进展怎么样",
    expectedData: {
      start: "2026-07-04T00:00:00",
      end: "2026-07-06T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
    minEvidenceItems: 2,
    minToolCalls: 2,
    requiredToolNames: ["getProjectMemory"],
  },
  {
    id: "work-session-review",
    question: "复盘 2026-06-16 下午 activity_collector 的工作过程",
    expectedData: {
      start: "2026-06-16T12:00:00",
      end: "2026-06-16T23:59:59",
      minRawEvents: 100,
      minFrames: 100,
    },
    minEvidenceItems: 5,
    minToolCalls: 5,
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
    now: new Date("2026-07-06T16:45:00+08:00"),
    ranges: new Map(),
    profiles: new Map(),
    timelines: new Map(),
  };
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

function assertAnswerQuality(testCase: EvaluationCase, content: string) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized.length < 120) {
    throw new Error(`answer is too short for ${testCase.id}: ${JSON.stringify(normalized)}`);
  }
  if (!/证据|依据|窗口|时间线|OCR|数据|截图|浏览器|开发|活动/.test(normalized)) {
    throw new Error(`answer does not describe evidence basis for ${testCase.id}`);
  }
}

async function evaluateCase(testCase: EvaluationCase) {
  const context = createContext();

  console.log(`\n=== ${testCase.id} ===`);
  console.log(`QUESTION ${testCase.question}`);
  assertLocalDataAvailable(testCase, context);

  const result = await runEvidenceLoop({
    question: testCase.question,
    context,
    callbacks: {
      onThinking: (message, data) => console.log("THINKING", message, JSON.stringify(data ?? {})),
      onToolStart: (call) =>
        console.log("TOOL_START", call.id, call.toolName, JSON.stringify(call.input)),
      onToolFinish: (item) => console.log("TOOL_FINISH", item.toolCallId, item.summary),
    },
  });

  console.log(
    "UNDERSTANDING",
    JSON.stringify(
      {
        intent: result.understanding.intent,
        activityQuestion: result.understanding.activityQuestion,
        timeRange: result.understanding.timeRange,
        target: result.understanding.target,
      },
      null,
      2,
    ),
  );
  console.log(
    "ROUNDS",
    JSON.stringify(
      result.rounds.map((round) => ({
        round: round.round,
        status: round.decision.status,
        reasoning: round.decision.reasoning,
        tools: round.decision.nextToolCalls.map((call) => call.toolName),
      })),
      null,
      2,
    ),
  );
  console.log(
    "VERIFY",
    JSON.stringify(
      {
        status: result.verification.status,
        requiredRevision: result.verification.requiredRevision,
        warnings: result.verification.warnings,
      },
      null,
      2,
    ),
  );

  if (result.evidence.length < testCase.minEvidenceItems) {
    throw new Error(
      `too few evidence items for ${testCase.id}: ${result.evidence.length} < ${testCase.minEvidenceItems}`,
    );
  }
  if (result.toolCallsCount < testCase.minToolCalls) {
    throw new Error(
      `too few tool calls for ${testCase.id}: ${result.toolCallsCount} < ${testCase.minToolCalls}`,
    );
  }
  for (const requiredToolName of testCase.requiredToolNames ?? []) {
    if (!result.evidence.some((item) => item.toolName === requiredToolName)) {
      throw new Error(`required tool was not used for ${testCase.id}: ${requiredToolName}`);
    }
  }
  if (result.verification.requiredRevision) {
    throw new Error(`verification requires revision for ${testCase.id}`);
  }
  assertAnswerQuality(testCase, result.draft.content);

  console.log("ANSWER_PREVIEW", result.draft.content.replace(/\s+/g, " ").slice(0, 900));
}

async function main() {
  const cases = selectedCases();
  console.log(`Agent evidence-loop evaluation cases: ${cases.length}`);
  for (const testCase of cases) {
    await evaluateCase(testCase);
  }
  console.log("\nAgent evidence-loop evaluation completed.");
}

main().catch((error) => {
  console.error("AGENT_EVALUATION_FAILED");
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
