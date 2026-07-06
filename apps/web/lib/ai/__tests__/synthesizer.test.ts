import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecutionResult, PlanningResult } from "../plan-schema";
import { finalAnswerDraftSchema } from "../plan-schema";

vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: {
    object: vi.fn((definition) => definition),
  },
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

import { generateText } from "ai";
import { synthesizeAnswer } from "../synthesizer";

describe("synthesizer contract", () => {
  beforeEach(() => {
    vi.mocked(generateText).mockReset();
  });

  function modelText(content: string) {
    return { text: content };
  }

  function modelDraft(content: string, sourceStepIds: string[] = []) {
    return {
      output: {
        content,
        sections: [{ title: "结论", summary: content.replace(/\s+/g, " ").slice(0, 60) }],
        majorClaims:
          sourceStepIds.length > 0
            ? [
                {
                  claim: "已完成验证",
                  sourceStepIds,
                  evidenceRefs: [],
                  uncertainty: "low",
                },
              ]
            : [],
        assumptionsShown: [],
      },
    };
  }

  it("accepts concise quick answer drafts", () => {
    const draft = finalAnswerDraftSchema.parse({
      content: "## 简洁结论\n今天 VSCode 约使用 10 分钟。",
      sections: [{ title: "简洁结论", summary: "VSCode 约 10 分钟" }],
      majorClaims: [
        {
          claim: "VSCode 约 10 分钟",
          sourceStepIds: ["top_windows"],
          evidenceRefs: [],
          uncertainty: "low",
        },
      ],
      assumptionsShown: [],
    });
    expect(draft.content).toContain("简洁结论");
  });

  it("models standard report execution inputs", () => {
    const planning: PlanningResult = {
      intent: "daily_report",
      complexity: "recipe",
      routeType: "recipe",
      confidence: 0.9,
      outputStyle: {
        format: "report",
        detailLevel: "normal",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: [],
      needsClarification: false,
      recipeId: "daily_report",
    };
    const execution: ExecutionResult = {
      id: "exec",
      planId: "plan",
      status: "completed",
      stepResults: [],
      evidence: [],
      warnings: [],
    };
    expect(planning.recipeId).toBe("daily_report");
    expect(execution.status).toBe("completed");
  });

  it("summarizes complex review execution with uncertainty", async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(modelText("## 复盘结论\n已完成验证。") as never)
      .mockResolvedValueOnce(modelDraft("## 复盘结论\n已完成验证。", ["timeline"]) as never);
    const planning: PlanningResult = {
      intent: "work_session_review",
      complexity: "custom",
      routeType: "custom",
      confidence: 0.8,
      outputStyle: {
        format: "report",
        detailLevel: "detailed",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: ["默认最近 7 天"],
      needsClarification: false,
      customPlan: [
        {
          id: "timeline",
          capability: "get_timeline",
          reason: "分类活动",
          inputFrom: ["resolve_range"],
          expectedOutput: "活动片段",
          required: true,
          onFailure: "stop_with_error",
        },
      ],
    };
    const execution: ExecutionResult = {
      id: "exec",
      planId: "plan",
      status: "partial",
      stepResults: [
        {
          stepId: "timeline",
          capability: "get_timeline",
          status: "completed",
          inputSummary: {},
          outputSummary: {},
        },
      ],
      evidence: [{ type: "activity_segment", summary: "VSCode 调试活动" }],
      warnings: ["部分数据缺失"],
    };
    const draft = await synthesizeAnswer({
      question: "复盘最近三天为什么进展慢",
      planning,
      executablePlan: {
        id: "plan",
        source: planning,
        routeType: "custom",
        resolvedParameters: { defaultRecentDays: 7, outputStyle: planning.outputStyle },
        assumptions: planning.assumptions,
        steps: [],
        validationStatus: "valid",
        validationErrors: [],
      },
      execution,
    });
    expect(draft.content).toContain("复盘结论");
    expect(draft.content).toContain("已完成验证");
    expect(draft.sections[0]?.title).toBe("结论");
    expect(draft.majorClaims[0]?.sourceStepIds).toEqual(["timeline"]);
  });

  it("uses plain model text for OpenAI-compatible providers", async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(modelText("## 结论\n已完成。") as never)
      .mockResolvedValueOnce(modelDraft("## 结论\n已完成。") as never);

    const planning: PlanningResult = {
      intent: "daily_report",
      complexity: "recipe",
      routeType: "recipe",
      confidence: 0.9,
      outputStyle: {
        format: "report",
        detailLevel: "normal",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: [],
      needsClarification: false,
      recipeId: "daily_report",
    };

    await synthesizeAnswer({
      question: "生成今天日报",
      planning,
      executablePlan: {
        id: "plan",
        source: planning,
        routeType: "recipe",
        resolvedParameters: { defaultRecentDays: 7, outputStyle: planning.outputStyle },
        assumptions: [],
        steps: [],
        validationStatus: "valid",
        validationErrors: [],
      },
      execution: {
        id: "exec",
        planId: "plan",
        status: "completed",
        stepResults: [],
        evidence: [],
        warnings: [],
      },
    });

    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(generateText).mock.calls[0]?.[0]).toMatchObject({
      timeout: { totalMs: 12000 },
    });
    expect(vi.mocked(generateText).mock.calls[1]?.[0]).toMatchObject({
      timeout: { totalMs: 12000 },
    });
    expect(vi.mocked(generateText).mock.calls[0]?.[0]).not.toHaveProperty("output");
    expect(vi.mocked(generateText).mock.calls[0]?.[0]).not.toHaveProperty("providerOptions");
    expect(vi.mocked(generateText).mock.calls[1]?.[0]).toHaveProperty("output");
  });

  it("throws if claim extraction changes the answer content", async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce(modelText("## 结论\n已完成。") as never)
      .mockResolvedValueOnce(modelDraft("## 结论\n被改写。") as never);

    const planning: PlanningResult = {
      intent: "daily_report",
      complexity: "recipe",
      routeType: "recipe",
      confidence: 0.9,
      outputStyle: {
        format: "report",
        detailLevel: "normal",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: [],
      needsClarification: false,
      recipeId: "daily_report",
    };

    await expect(
      synthesizeAnswer({
        question: "生成今天日报",
        planning,
        executablePlan: {
          id: "plan",
          source: planning,
          routeType: "recipe",
          resolvedParameters: { defaultRecentDays: 7, outputStyle: planning.outputStyle },
          assumptions: [],
          steps: [],
          validationStatus: "valid",
          validationErrors: [],
        },
        execution: {
          id: "exec",
          planId: "plan",
          status: "completed",
          stepResults: [],
          evidence: [],
          warnings: [],
        },
      }),
    ).rejects.toThrow("Claim extractor changed synthesized answer content");
  });

  it("uses the model for direct-answer routes", async () => {
    vi.mocked(generateText).mockResolvedValue(
      modelText("我可以回答活动数据相关问题，也可以说明我的能力边界。") as never,
    );

    const planning: PlanningResult = {
      intent: "non_activity_chat",
      complexity: "none",
      routeType: "direct_answer",
      confidence: 0.95,
      outputStyle: {
        format: "answer",
        detailLevel: "brief",
        includeEvidence: false,
        includeScreenshots: false,
      },
      assumptions: [],
      needsClarification: false,
    };

    const draft = await synthesizeAnswer({
      question: "你能做什么？",
      planning,
      executablePlan: {
        id: "plan",
        source: planning,
        routeType: "direct_answer",
        resolvedParameters: { defaultRecentDays: 7, outputStyle: planning.outputStyle },
        assumptions: [],
        steps: [],
        validationStatus: "valid",
        validationErrors: [],
      },
      execution: {
        id: "exec",
        planId: "plan",
        status: "skipped",
        stepResults: [],
        evidence: [],
        warnings: [],
      },
    });

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(draft.content).toContain("能力边界");
  });
});
