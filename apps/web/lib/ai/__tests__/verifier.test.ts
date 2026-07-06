import { describe, expect, it } from "vitest";
import type { ExecutionResult, FinalAnswerDraft, PlanningResult } from "../plan-schema";
import { verifyAnswer } from "../verifier";

const planning: PlanningResult = {
  intent: "quick_app_usage",
  complexity: "quick",
  routeType: "quick",
  confidence: 0.9,
  outputStyle: {
    format: "answer",
    detailLevel: "brief",
    includeEvidence: false,
    includeScreenshots: false,
  },
  assumptions: [],
  needsClarification: false,
  recipeId: "quick_app_usage",
};

const execution: ExecutionResult = {
  id: "exec",
  planId: "plan",
  status: "completed",
  stepResults: [
    {
      stepId: "top_windows",
      capability: "get_top_windows",
      status: "completed",
      inputSummary: {},
      outputSummary: {},
    },
  ],
  evidence: [],
  warnings: [],
};

describe("verifier", () => {
  it("passes supported claims", () => {
    const draft: FinalAnswerDraft = {
      content: "answer",
      sections: [],
      assumptionsShown: [],
      majorClaims: [
        {
          claim: "VSCode 10 分钟",
          sourceStepIds: ["top_windows"],
          evidenceRefs: [],
          uncertainty: "low",
        },
      ],
    };
    expect(verifyAnswer({ draft, execution, planning }).status).toBe("passed");
  });

  it("fails unsupported strong claims", () => {
    const draft: FinalAnswerDraft = {
      content: "answer",
      sections: [],
      assumptionsShown: [],
      majorClaims: [
        { claim: "完成了所有任务", sourceStepIds: [], evidenceRefs: [], uncertainty: "none" },
      ],
    };
    expect(verifyAnswer({ draft, execution, planning }).status).toBe("failed");
  });

  it("fails activity answers without extracted major claims", () => {
    const draft: FinalAnswerDraft = {
      content: "今天主要使用了 VSCode。",
      sections: [],
      assumptionsShown: [],
      majorClaims: [],
    };
    const result = verifyAnswer({ draft, execution, planning });

    expect(result.status).toBe("failed");
    expect(result.requiredRevision).toBe(true);
    expect(result.warnings).toContain("活动类回答没有抽取到可检查的主要结论。");
  });

  it("allows clarification answers without major claims", () => {
    const clarificationPlan: PlanningResult = {
      ...planning,
      needsClarification: true,
      clarificationQuestion: "请补充项目名称。",
    };
    const draft: FinalAnswerDraft = {
      content: "请补充项目名称。",
      sections: [],
      assumptionsShown: [],
      majorClaims: [],
    };

    expect(verifyAnswer({ draft, execution, planning: clarificationPlan }).status).toBe("passed");
  });
});
