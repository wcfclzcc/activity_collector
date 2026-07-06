import { describe, expect, it } from "vitest";
import type { ToolContext } from "@/types/tools";
import { buildExecutablePlan, executePlan } from "../executor";
import { DEFAULT_ANALYSIS_PERMISSIONS } from "../llm-config";
import type { PlanningResult } from "../plan-schema";

const context = {
  permissions: DEFAULT_ANALYSIS_PERMISSIONS,
  ranges: new Map(),
  profiles: new Map(),
  timelines: new Map(),
} as ToolContext;

function quickAppUsagePlan(): PlanningResult {
  return {
    intent: "quick_app_usage",
    complexity: "quick",
    routeType: "quick",
    confidence: 0.84,
    timeRangeHint: "今天",
    target: { app: "VSCode", topic: "VSCode", keywords: ["VSCode"] },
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
}

function quickActivityLookupPlan(): PlanningResult {
  return {
    intent: "quick_activity_lookup",
    complexity: "quick",
    routeType: "quick",
    confidence: 0.84,
    timeRangeHint: "2026-06-16 下午",
    target: { app: "Code", topic: "Code", keywords: ["Code"] },
    outputStyle: {
      format: "answer",
      detailLevel: "brief",
      includeEvidence: false,
      includeScreenshots: false,
    },
    assumptions: [],
    needsClarification: false,
    recipeId: "quick_activity_lookup",
  };
}

function customReviewPlan(): PlanningResult {
  return {
    intent: "work_session_review",
    complexity: "custom",
    routeType: "custom",
    confidence: 0.78,
    timeRangeHint: "最近三天",
    target: {
      project: "activity_collector",
      topic: "activity_collector",
      keywords: ["activity_collector"],
    },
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
        reason: "确定复盘使用的本地时间范围",
        inputFrom: ["question"],
        expectedOutput: "range_id 和数据覆盖情况",
        required: true,
        onFailure: "stop_with_error",
      },
      {
        id: "timeline",
        capability: "get_timeline",
        reason: "获取完整活动时间线用于活动分类",
        inputFrom: ["resolve_range"],
        expectedOutput: "活动片段列表",
        required: true,
        onFailure: "stop_with_error",
      },
    ],
  };
}

describe("executor plan building", () => {
  it("expands quick plans without full report generation", () => {
    const plan = buildExecutablePlan(quickAppUsagePlan(), context);
    expect(plan.routeType).toBe("quick");
    expect(plan.steps.map((step) => step.capability)).not.toContain("generateDailyReport");
  });

  it("passes target keywords into quick activity timeline filters", async () => {
    const source = quickActivityLookupPlan();
    const startedInputs: Record<string, unknown>[] = [];

    await expect(
      executePlan(
        {
          id: "plan",
          source,
          routeType: "custom",
          resolvedParameters: {
            defaultRecentDays: 7,
            outputStyle: source.outputStyle,
          },
          assumptions: [],
          validationStatus: "valid",
          validationErrors: [],
          steps: [
            {
              id: "keyword_probe",
              capability: "missing_capability",
              input: { keywords: "$target.keywords", topic: "$target.keywords" },
              required: true,
              reason: "test keyword hydration",
              onFailure: "stop_with_error",
            },
          ],
        },
        context,
        {
          onStepStart: (step) => {
            startedInputs.push(step.input);
          },
        },
      ),
    ).rejects.toThrow();

    expect(startedInputs[0]?.keywords).toEqual(["Code"]);
    expect(startedInputs[0]?.topic).toBe("Code");
  });

  it("throws on unknown recipe ids instead of falling back to a default recipe", () => {
    const source = {
      ...quickAppUsagePlan(),
      recipeId: "missing_recipe",
    };

    expect(() => buildExecutablePlan(source, context)).toThrow("unknown recipeId: missing_recipe");
  });

  it("keeps custom plan steps validated and executable", () => {
    const plan = buildExecutablePlan(customReviewPlan(), context);
    expect(plan.routeType).toBe("custom");
    expect(plan.validationStatus).toBe("valid");
    expect(plan.steps.length).toBeGreaterThan(0);
  });

  it("links custom range-dependent steps to the actual resolve_time_range step id", () => {
    const source = customReviewPlan();
    source.routeType = "custom";
    source.complexity = "custom";
    source.customPlan = [
      {
        id: "time_window",
        capability: "resolve_time_range",
        reason: "resolve time",
        inputFrom: ["question"],
        expectedOutput: "range",
        required: true,
        onFailure: "stop_with_error",
      },
      {
        id: "profile",
        capability: "get_activity_profile",
        reason: "profile",
        inputFrom: ["time_window"],
        expectedOutput: "profile",
        required: true,
        onFailure: "stop_with_error",
      },
    ];

    const plan = buildExecutablePlan(source, context);
    expect(plan.steps[1].input.range_id).toBe("$steps.time_window.range_id");
  });

  it("does not let empty planner limits override generated range references", () => {
    const source = customReviewPlan();
    source.routeType = "custom";
    source.complexity = "custom";
    source.customPlan = [
      {
        id: "time_window",
        capability: "resolve_time_range",
        reason: "resolve time",
        inputFrom: ["question"],
        expectedOutput: "range",
        required: true,
        onFailure: "stop_with_error",
      },
      {
        id: "profile",
        capability: "get_activity_profile",
        reason: "profile",
        inputFrom: ["time_window"],
        expectedOutput: "profile",
        required: true,
        onFailure: "stop_with_error",
        limits: { range_id: "" },
      },
      {
        id: "clusters",
        capability: "clusterTimeline",
        reason: "cluster",
        inputFrom: ["time_window"],
        expectedOutput: "clusters",
        required: true,
        onFailure: "stop_with_error",
        limits: { range_id: "", purpose: "project_progress" },
      },
    ];

    const plan = buildExecutablePlan(source, context);
    expect(plan.steps[1].input.range_id).toBe("$steps.time_window.range_id");
    expect(plan.steps[2].input.range_id).toBe("$steps.time_window.range_id");
    expect(plan.steps[2].input.purpose).toBe("project_progress");
  });

  it("throws on step failure instead of returning a partial result", async () => {
    const source = quickAppUsagePlan();
    await expect(
      executePlan(
        {
          id: "plan",
          source,
          routeType: "custom",
          resolvedParameters: {
            defaultRecentDays: 7,
            outputStyle: source.outputStyle,
          },
          assumptions: [],
          validationStatus: "valid",
          validationErrors: [],
          steps: [
            {
              id: "bad_step",
              capability: "missing_capability",
              input: {},
              required: true,
              reason: "test failure",
              onFailure: "stop_with_error",
            },
            {
              id: "project_probe",
              capability: "identifyProject",
              input: {},
              required: false,
              reason: "test successful optional step",
              onFailure: "stop_with_error",
            },
          ],
        },
        context,
      ),
    ).rejects.toThrow("unsupported capability: missing_capability");
  });

  it("records the failed step before throwing", async () => {
    const source = quickAppUsagePlan();
    const finishedSteps: string[] = [];
    await expect(
      executePlan(
        {
          id: "plan",
          source,
          routeType: "custom",
          resolvedParameters: {
            defaultRecentDays: 7,
            outputStyle: source.outputStyle,
          },
          assumptions: [],
          validationStatus: "valid",
          validationErrors: [],
          steps: [
            {
              id: "required_stop",
              capability: "missing_capability",
              input: {},
              required: true,
              reason: "test required stop failure",
              onFailure: "stop_with_error",
            },
            {
              id: "should_not_run",
              capability: "missing_optional_capability",
              input: {},
              required: false,
              reason: "must not execute after required stop",
              onFailure: "stop_with_error",
            },
          ],
        },
        context,
        {
          onStepFinish: (result) => {
            finishedSteps.push(result.stepId);
          },
        },
      ),
    ).rejects.toThrow("unsupported capability: missing_capability");
    expect(finishedSteps).toEqual(["required_stop"]);
  });
});
