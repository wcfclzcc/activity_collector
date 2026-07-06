import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({
  Output: {
    object: vi.fn((value: unknown) => value),
  },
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

import { generateText } from "ai";
import type { ToolContext } from "@/types/tools";
import { DEFAULT_ANALYSIS_PERMISSIONS } from "../llm-config";
import { applyConversationCorrection, createPlan } from "../planner";

const context = {
  permissions: DEFAULT_ANALYSIS_PERMISSIONS,
  ranges: new Map(),
  profiles: new Map(),
  timelines: new Map(),
} as ToolContext;

describe("planner model routing", () => {
  beforeEach(() => {
    vi.mocked(generateText).mockReset();
  });

  it("calls the model even for non-activity chat", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: {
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
      },
    } as never);

    const plan = await createPlan("你好", context);

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: { totalMs: 12000 } }),
    );
    expect(plan.routeType).toBe("direct_answer");
  });

  it("passes corrected conversation context into the model prompt", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: {
        intent: "project_progress",
        complexity: "recipe",
        routeType: "recipe",
        confidence: 0.82,
        timeRangeHint: "最近 7 天",
        target: { project: "activity_collector", keywords: ["activity_collector"] },
        outputStyle: {
          format: "report",
          detailLevel: "normal",
          includeEvidence: true,
          includeScreenshots: true,
        },
        assumptions: [],
        needsClarification: false,
        recipeId: "project_progress",
      },
    } as never);

    await createPlan("不是这个项目，是 activity_collector", context, [
      { role: "user", content: "帮我总结一下那个项目最近的情况" },
    ]);

    const prompt = JSON.parse(String(vi.mocked(generateText).mock.calls[0]?.[0].prompt));
    expect(prompt.question).toBe("不是这个项目，是 activity_collector");
    expect(prompt.contextualQuestion).toContain("帮我总结一下那个项目最近的情况");
    expect(prompt.contextualQuestion).toContain(
      "当前用户问题：不是这个项目，是 activity_collector",
    );
  });
});

describe("conversation correction", () => {
  it("combines the previous user question with the correction", () => {
    expect(
      applyConversationCorrection("时间改成昨天", [{ role: "user", content: "生成今天日报" }]),
    ).toBe("生成今天日报\n用户纠正：时间改成昨天");
  });
});
