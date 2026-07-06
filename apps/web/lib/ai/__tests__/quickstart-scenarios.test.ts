import { describe, expect, it } from "vitest";
import type { PlanningResult } from "../plan-schema";
import { verifyAnswer } from "../verifier";

function dailyReportPlan(): PlanningResult {
  return {
    intent: "daily_report",
    complexity: "recipe",
    routeType: "recipe",
    confidence: 0.9,
    timeRangeHint: "昨天",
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
}

describe("quickstart regression scenarios", () => {
  it("represents vague project questions as model clarification plans", () => {
    const plan: PlanningResult = {
      intent: "project_progress",
      complexity: "recipe",
      routeType: "recipe",
      confidence: 0.72,
      timeRangeHint: "最近 7 天",
      outputStyle: {
        format: "report",
        detailLevel: "normal",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: ["用户提到了泛指项目，但目标项目不明确。"],
      needsClarification: true,
      clarificationQuestion: "请告诉我你想总结的是哪个项目。",
      recipeId: "project_progress",
    };

    expect(plan.needsClarification).toBe(true);
    expect(plan.clarificationQuestion).toContain("哪个项目");
  });

  it("models non-activity chat as a direct-answer route without local tool execution", () => {
    const plan: PlanningResult = {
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

    expect(plan.routeType).toBe("direct_answer");
  });

  it("represents complex custom review scenarios with explicit model-planned steps", () => {
    const plan: PlanningResult = {
      intent: "work_session_review",
      complexity: "custom",
      routeType: "custom",
      confidence: 0.8,
      timeRangeHint: "最近三天",
      target: { project: "activity_collector", keywords: ["activity_collector"] },
      outputStyle: {
        format: "report",
        detailLevel: "detailed",
        includeEvidence: true,
        includeScreenshots: true,
      },
      assumptions: [],
      needsClarification: false,
      customPlan: [
        {
          id: "resolve_range",
          capability: "resolve_time_range",
          reason: "确定复盘范围",
          inputFrom: ["question"],
          expectedOutput: "range_id",
          required: true,
          onFailure: "stop_with_error",
        },
        {
          id: "timeline",
          capability: "get_timeline",
          reason: "还原活动过程",
          inputFrom: ["resolve_range"],
          expectedOutput: "活动片段",
          required: true,
          onFailure: "stop_with_error",
        },
      ],
    };

    expect(plan.routeType).toBe("custom");
    expect(plan.customPlan?.length).toBeGreaterThan(0);
  });

  it("flags unsupported strong claims during evidence verification", () => {
    const result = verifyAnswer({
      planning: dailyReportPlan(),
      execution: {
        id: "e",
        planId: "p",
        status: "completed",
        stepResults: [],
        evidence: [],
        warnings: [],
      },
      draft: {
        content: "昨天完成了所有核心工作。",
        sections: [],
        assumptionsShown: [],
        majorClaims: [
          {
            claim: "昨天完成了所有核心工作",
            sourceStepIds: [],
            evidenceRefs: [],
            uncertainty: "none",
          },
        ],
      },
    });
    expect(result.requiredRevision).toBe(true);
  });
});
