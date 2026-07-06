import { describe, expect, it } from "vitest";
import { planningResultSchema, validatePlanningResult } from "../plan-schema";

describe("plan schema", () => {
  it("accepts valid quick plan", () => {
    const parsed = planningResultSchema.parse({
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
    });
    expect(parsed.routeType).toBe("quick");
  });

  it("rejects recipe plans without recipeId", () => {
    expect(() =>
      planningResultSchema.parse({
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
      }),
    ).toThrow();
  });

  it("rejects unsupported custom capabilities", () => {
    expect(() =>
      validatePlanningResult(
        {
          intent: "work_session_review",
          complexity: "custom",
          routeType: "custom",
          confidence: 0.9,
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
              id: "bad",
              capability: "not_real",
              reason: "x",
              inputFrom: [],
              expectedOutput: "x",
              required: true,
              onFailure: "stop_with_error",
            },
          ],
        },
        ["resolve_time_range"],
      ),
    ).toThrow(/unsupported/);
  });
});
