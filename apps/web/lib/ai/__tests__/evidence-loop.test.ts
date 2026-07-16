import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext, ToolDefinition, ToolHandler } from "@/types/tools";
import { DEFAULT_ANALYSIS_PERMISSIONS } from "../llm-config";

vi.mock("ai", () => ({
  generateText: vi.fn(),
}));

vi.mock("../models", () => ({
  getLlmConfig: vi.fn(() => ({
    model: "mock-model",
    timeout_sec: 12,
  })),
  getLlmTimeout: vi.fn((config: { timeout_sec: number }) => ({
    totalMs: config.timeout_sec * 1000,
  })),
  getModel: vi.fn(() => "mock-model"),
  supportsTemperature: vi.fn(() => true),
}));

const toolSchemas: Record<string, ToolDefinition> = {
  resolve_time_range: {
    name: "resolve_time_range",
    description: "resolve range",
    parameters: {
      type: "object",
      properties: { question: { type: "string" }, default_recent_days: { type: "integer" } },
      required: ["question"],
    },
  },
  getProjectMemory: {
    name: "getProjectMemory",
    description: "project memory",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
        range_id: { type: "string" },
      },
      required: ["query"],
    },
  },
  getDailyMemory: {
    name: "getDailyMemory",
    description: "daily memory",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string" },
        range_id: { type: "string" },
      },
      required: [],
    },
  },
  applyUserCorrection: {
    name: "applyUserCorrection",
    description: "correction",
    parameters: {
      type: "object",
      properties: {
        incorrect_alias: { type: "string" },
        correct_project_name: { type: "string" },
        correction_text: { type: "string" },
      },
      required: ["incorrect_alias", "correct_project_name", "correction_text"],
    },
  },
  get_activity_profile: {
    name: "get_activity_profile",
    description: "profile",
    parameters: {
      type: "object",
      properties: { range_id: { type: "string" } },
      required: ["range_id"],
    },
  },
  get_top_windows: {
    name: "get_top_windows",
    description: "top windows",
    parameters: {
      type: "object",
      properties: { range_id: { type: "string" }, limit: { type: "integer" } },
      required: ["range_id"],
    },
  },
  get_timeline: {
    name: "get_timeline",
    description: "timeline",
    parameters: {
      type: "object",
      properties: {
        range_id: { type: "string" },
        limit: { type: "integer" },
        min_duration_seconds: { type: "integer" },
        keywords: { type: "array", items: { type: "string" } },
      },
      required: ["range_id"],
    },
  },
  getBrowserContext: {
    name: "getBrowserContext",
    description: "browser",
    parameters: {
      type: "object",
      properties: {
        range_id: { type: "string" },
        query: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["range_id"],
    },
  },
};

const handlers: Record<string, ToolHandler> = {
  resolve_time_range: vi.fn(() => ({
    range_id: "range_1",
    requested_range: { start: "2026-06-16 00:00:00", end: "2026-06-16 23:59:59" },
    profile: { raw_events: 100, frames: 20 },
  })),
  get_activity_profile: vi.fn((input) => ({
    range_id: input.range_id,
    profile: { raw_events: 100, frames: 20 },
  })),
  get_top_windows: vi.fn((input) => ({
    range_id: input.range_id,
    windows: [{ process_name: "Code", window_title: "activity_collector", duration_seconds: 3600 }],
  })),
  get_timeline: vi.fn((input) => ({
    range_id: input.range_id,
    timeline_id: "timeline_1",
    segments: [{ process_name: "Code", window_title: "agent.ts", duration_seconds: 600 }],
  })),
  getProjectMemory: vi.fn((input) => ({
    matched: input.query === "小程序",
    query: input.query,
    projects:
      input.query === "小程序"
        ? [
            {
              id: "project_homework_parent",
              name: "homework-parent",
              updates: [{ date: "2026-06-16", summary: "推进小程序", evidenceRefs: [] }],
            },
          ]
        : [],
  })),
  getDailyMemory: vi.fn((input) => ({
    matched: false,
    range_id: input.range_id,
    dailySummary: null,
    evidenceRefs: [],
  })),
  applyUserCorrection: vi.fn((input) => ({
    projectId: "project_homework_parent",
    correction: input,
  })),
  getBrowserContext: vi.fn((input) => ({
    range_id: input.range_id,
    browser_context: [{ window_title: "AI SDK docs", duration_seconds: 300 }],
  })),
};

vi.mock("@/lib/tools", () => ({
  createTools: vi.fn(() => ({
    tools: toolSchemas,
    handlers,
  })),
}));

vi.mock("../capabilities", () => ({
  getCapabilityDescriptors: vi.fn(() =>
    Object.values(toolSchemas).map((tool) => ({
      name: tool.name,
      description: tool.description,
      requiredInputs: tool.parameters.required,
      optionalInputs: [],
    })),
  ),
}));

import { generateText } from "ai";
import { runEvidenceLoop } from "../evidence-loop";

const context = {
  permissions: DEFAULT_ANALYSIS_PERMISSIONS,
  ranges: new Map(),
  profiles: new Map(),
  timelines: new Map(),
  now: new Date("2026-07-04T20:30:00+08:00"),
} as ToolContext;

function understanding(overrides: Record<string, unknown> = {}) {
  return {
    text: JSON.stringify({
      intent: "daily_report",
      activityQuestion: true,
      confidence: 0.9,
      timeRange: { status: "explicit", query: "2026-06-16" },
      target: { keywords: ["activity_collector"] },
      missingInformation: [],
      evidenceGoals: ["主要窗口", "浏览器上下文"],
      ...overrides,
    }),
  };
}

function decision(output: Record<string, unknown>) {
  return { text: JSON.stringify(output) };
}

function text(content: string) {
  return { text: content };
}

function claims(content: string, sourceCallIds: string[]) {
  return {
    text: JSON.stringify({
      content,
      sections: [{ title: "结论", summary: "有证据的结论" }],
      majorClaims: [
        {
          claim: "主要在 activity_collector 上工作",
          sourceCallIds,
          evidenceRefs: [],
          uncertainty: "low",
        },
      ],
      assumptionsShown: [],
    }),
  };
}

describe("evidence loop", () => {
  beforeEach(() => {
    vi.mocked(generateText).mockReset();
    for (const handler of Object.values(handlers)) {
      vi.mocked(handler).mockClear();
    }
  });

  it("runs initial probe, then lets the model request more evidence before answering", async () => {
    const answer = "## 结论\n主要在 activity_collector 上工作，依据窗口和浏览器上下文。";
    vi.mocked(generateText)
      .mockResolvedValueOnce(understanding() as never)
      .mockResolvedValueOnce(
        decision({
          status: "need_more_evidence",
          reasoning: "需要浏览器上下文确认资料查阅。",
          nextToolCalls: [
            {
              id: "browser",
              toolName: "getBrowserContext",
              input: { range_id: "$calls.resolve_range.range_id", query: "activity_collector" },
              purpose: "查看相关网页上下文。",
            },
          ],
          answerPlan: [],
        }) as never,
      )
      .mockResolvedValueOnce(
        decision({
          status: "ready_to_answer",
          reasoning: "窗口、时间线和浏览器上下文足够回答。",
          nextToolCalls: [],
          answerPlan: ["总结主要工作", "列出证据"],
        }) as never,
      )
      .mockResolvedValueOnce(text(answer) as never)
      .mockResolvedValueOnce(claims(answer, ["daily_memory", "browser"]) as never);

    const result = await runEvidenceLoop({
      question: "生成 2026-06-16 的日报",
      context,
    });

    expect(result.toolCallsCount).toBe(3);
    expect(result.rounds.map((round) => round.decision.status)).toEqual([
      "need_more_evidence",
      "need_more_evidence",
      "ready_to_answer",
    ]);
    expect(handlers.getBrowserContext).toHaveBeenCalledWith({
      range_id: "range_1",
      query: "activity_collector",
    });
    expect(result.verification.status).toBe("passed");
    expect(result.draft.content).toContain("activity_collector");
  });

  it("asks the model-provided clarification when an activity question has no time range", async () => {
    vi.mocked(generateText).mockResolvedValueOnce(
      understanding({
        timeRange: { status: "missing" },
        missingInformation: ["时间范围"],
        clarificationQuestion: "你想分析哪一天或哪一段时间？",
      }) as never,
    );

    const result = await runEvidenceLoop({
      question: "生成日报",
      context,
    });

    expect(result.toolCallsCount).toBe(0);
    expect(result.draft.content).toBe("你想分析哪一天或哪一段时间？");
    expect(handlers.resolve_time_range).not.toHaveBeenCalled();
  });

  it("asks for clarification when a relative time range is vague instead of crashing", async () => {
    vi.mocked(generateText).mockResolvedValueOnce(
      understanding({
        timeRange: { status: "relative", query: "最近" },
      }) as never,
    );

    const result = await runEvidenceLoop({
      question: "最近主要在做哪些项目",
      context,
    });

    expect(result.toolCallsCount).toBe(0);
    expect(result.draft.content).toContain("哪个时间范围");
    expect(handlers.resolve_time_range).not.toHaveBeenCalled();
  });

  it("accepts explicit relative ranges like 最近一个月 without forcing defaultRecentDays", async () => {
    const answer = "## 结论\n最近一个月的项目进展有真实活动证据。";
    vi.mocked(generateText)
      .mockResolvedValueOnce(
        understanding({
          intent: "project_progress",
          timeRange: { status: "relative", query: "最近一个月" },
          target: { project: "activity_collector", keywords: ["activity_collector"] },
        }) as never,
      )
      .mockResolvedValueOnce(
        decision({
          status: "ready_to_answer",
          reasoning: "初始探测结果足够回答。",
          nextToolCalls: [],
          answerPlan: ["总结项目进度"],
        }) as never,
      )
      .mockResolvedValueOnce(text(answer) as never)
      .mockResolvedValueOnce(claims(answer, ["project_memory"]) as never);

    const result = await runEvidenceLoop({
      question: "最近一个月，做了哪些项目，大概什么进展",
      context,
    });

    expect(result.understanding.timeRange.query).toBe("最近一个月");
    expect(handlers.resolve_time_range).toHaveBeenCalledWith({ question: "最近一个月" });
    expect(result.draft.content).toContain("最近一个月");
  });

  it("accepts explicit relative ranges like 最近十天 without forcing a defaultRecentDays fallback", async () => {
    const answer = "## 结论\n最近十天的小程序项目进度有真实活动证据。";
    vi.mocked(generateText)
      .mockResolvedValueOnce(
        understanding({
          intent: "project_progress",
          timeRange: { status: "relative", query: "最近十天" },
          target: { project: "小程序", keywords: ["小程序"] },
        }) as never,
      )
      .mockResolvedValueOnce(
        decision({
          status: "ready_to_answer",
          reasoning: "初始探测结果足够回答。",
          nextToolCalls: [],
          answerPlan: ["总结项目进度"],
        }) as never,
      )
      .mockResolvedValueOnce(text(answer) as never)
      .mockResolvedValueOnce(claims(answer, ["project_memory"]) as never);

    const result = await runEvidenceLoop({
      question: "最近十天的",
      context,
      recentConversation: [
        { role: "user", content: "小程序这个项目的进度怎么样" },
        {
          role: "assistant",
          content: "你想查看哪个时间范围内的进度？例如今天、昨天、本周、最近几天。",
        },
      ],
    });

    expect(result.understanding.timeRange.query).toBe("最近十天");
    expect(handlers.resolve_time_range).toHaveBeenCalledWith({ question: "最近十天" });
    expect(handlers.getProjectMemory).toHaveBeenCalledWith({
      query: "小程序",
      range_id: "range_1",
    });
    expect(result.draft.content).toContain("小程序");
  });

  it("throws when the model repeats an identical tool call instead of silently continuing", async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(understanding() as never)
      .mockResolvedValueOnce(
        decision({
          status: "need_more_evidence",
          reasoning: "重复请求已执行的 daily memory。",
          nextToolCalls: [
            {
              id: "repeat_daily_memory",
              toolName: "getDailyMemory",
              input: { range_id: "$calls.resolve_range.range_id" },
              purpose: "重复 daily memory。",
            },
          ],
          answerPlan: [],
        }) as never,
      );

    await expect(
      runEvidenceLoop({
        question: "生成 2026-06-16 的日报",
        context,
      }),
    ).rejects.toThrow("duplicate tool call requested");
  });

  it("applies user memory corrections without requiring a time range", async () => {
    const answer = "已记录修正：这个 指向 homework-parent。";
    vi.mocked(generateText)
      .mockResolvedValueOnce(
        understanding({
          intent: "memory_correction",
          activityQuestion: false,
          timeRange: { status: "not_required" },
          correction: {
            incorrectAlias: "这个",
            correctProjectName: "homework-parent",
            correctionText: "这个不是小程序，是 homework-parent",
          },
          target: { keywords: [] },
        }) as never,
      )
      .mockResolvedValueOnce(
        decision({
          status: "ready_to_answer",
          reasoning: "用户修正已经写入 confirmed alias。",
          nextToolCalls: [],
          answerPlan: ["确认修正"],
        }) as never,
      )
      .mockResolvedValueOnce(text(answer) as never)
      .mockResolvedValueOnce(claims(answer, ["apply_user_correction"]) as never);

    const result = await runEvidenceLoop({
      question: "这个不是小程序，是 homework-parent",
      context,
    });

    expect(handlers.applyUserCorrection).toHaveBeenCalledWith({
      incorrect_alias: "这个",
      correct_project_name: "homework-parent",
      correction_text: "这个不是小程序，是 homework-parent",
    });
    expect(result.evidence[0].toolName).toBe("applyUserCorrection");
  });

  it("asks for intent clarification instead of throwing when a non-query is misclassified with an activity intent", async () => {
    vi.mocked(generateText).mockResolvedValueOnce(
      understanding({
        intent: "project_progress",
        activityQuestion: false,
        timeRange: { status: "not_required" },
        target: { project: "homework-parent", keywords: ["homework-parent", "homework-teacher"] },
      }) as never,
    );

    const result = await runEvidenceLoop({
      question:
        "homework-parent是家长端的，homework-teacher是教师端的，目前都是开发差不多了的，家长端联调完了，教师端还在优化，有些地方也没有联调完成",
      context,
    });

    expect(result.toolCallsCount).toBe(0);
    expect(result.draft.content).toContain("项目记忆修正");
    expect(handlers.resolve_time_range).not.toHaveBeenCalled();
  });
});
