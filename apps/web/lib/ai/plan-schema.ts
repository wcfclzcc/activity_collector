import { z } from "zod";

export const intentSchema = z.enum([
  "quick_app_usage",
  "quick_activity_lookup",
  "daily_report",
  "weekly_report",
  "project_progress",
  "task_review",
  "focus_review",
  "work_session_review",
  "blog_draft",
  "ad_hoc_activity_question",
  "non_activity_chat",
]);

export const complexitySchema = z.enum(["quick", "recipe", "custom", "none"]);
export const routeTypeSchema = z.enum(["quick", "recipe", "custom", "direct_answer"]);

export const outputStyleSchema = z.object({
  format: z.enum(["answer", "report", "meeting_update", "blog_draft"]).default("answer"),
  detailLevel: z.enum(["brief", "normal", "detailed"]).default("normal"),
  includeEvidence: z.boolean().default(true),
  includeScreenshots: z.boolean().default(false),
});

export const planTargetSchema = z
  .object({
    project: z.string().optional(),
    app: z.string().optional(),
    topic: z.string().optional(),
    keywords: z.array(z.string()).default([]),
  })
  .partial()
  .optional();

export const plannedStepSchema = z.object({
  id: z.string().min(1),
  capability: z.string().min(1),
  reason: z.string().min(1),
  inputFrom: z.array(z.string()).default([]),
  expectedOutput: z.string().min(1),
  required: z.boolean().default(true),
  onFailure: z.literal("stop_with_error").default("stop_with_error"),
  limits: z.record(z.unknown()).optional(),
});

export const planningResultSchema = z
  .object({
    intent: intentSchema,
    complexity: complexitySchema,
    routeType: routeTypeSchema,
    confidence: z.number().min(0).max(1),
    timeRangeHint: z.string().optional(),
    target: planTargetSchema,
    outputStyle: outputStyleSchema,
    assumptions: z.array(z.string()).default([]),
    needsClarification: z.boolean().default(false),
    clarificationQuestion: z.string().optional(),
    recipeId: z.string().optional(),
    customPlan: z.array(plannedStepSchema).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.routeType === "recipe" && !value.recipeId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "recipe route requires recipeId" });
    }
    if (value.routeType === "custom" && (!value.customPlan || value.customPlan.length === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "custom route requires customPlan" });
    }
    if (value.needsClarification && !value.clarificationQuestion) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "clarification requires clarificationQuestion",
      });
    }
    if (value.routeType === "direct_answer" && value.intent !== "non_activity_chat") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "direct_answer route is for non_activity_chat only",
      });
    }
  });

export const executableStepSchema = z.object({
  id: z.string().min(1),
  capability: z.string().min(1),
  input: z.record(z.unknown()).default({}),
  inputRefs: z.record(z.string()).optional(),
  required: z.boolean().default(true),
  reason: z.string().min(1),
  onFailure: z.literal("stop_with_error").default("stop_with_error"),
});

export const executablePlanSchema = z.object({
  id: z.string().min(1),
  source: planningResultSchema,
  routeType: routeTypeSchema,
  resolvedParameters: z.object({
    timeRangeHint: z.string().optional(),
    defaultRecentDays: z.number().int().min(1).max(90).default(7),
    target: planTargetSchema,
    outputStyle: outputStyleSchema,
  }),
  assumptions: z.array(z.string()).default([]),
  steps: z.array(executableStepSchema).default([]),
  validationStatus: z.enum(["valid", "invalid", "needs_clarification"]),
  validationErrors: z.array(z.string()).default([]),
});

export const executionStepResultSchema = z.object({
  stepId: z.string(),
  capability: z.string(),
  status: z.enum(["completed", "failed", "skipped"]),
  inputSummary: z.record(z.unknown()).default({}),
  outputSummary: z.record(z.unknown()).default({}),
  error: z.string().optional(),
  durationMs: z.number().optional(),
});

export const evidenceItemSchema = z.object({
  type: z.enum(["timeline", "statistics", "screenshot", "activity_segment", "text_context"]),
  summary: z.string(),
  timeRange: z.string().optional(),
  sourceRef: z.string().optional(),
  thumbnailUrl: z.string().nullable().optional(),
});

export const executionResultSchema = z.object({
  id: z.string(),
  planId: z.string(),
  status: z.enum(["completed", "partial", "failed", "skipped"]),
  stepResults: z.array(executionStepResultSchema),
  dataCoverage: z
    .object({
      start: z.string().optional(),
      end: z.string().optional(),
      label: z.string().optional(),
      rawEvents: z.number().optional(),
      interactionEvents: z.number().optional(),
      frames: z.number().optional(),
    })
    .optional(),
  evidence: z.array(evidenceItemSchema).default([]),
  warnings: z.array(z.string()).default([]),
});

export const finalAnswerDraftSchema = z.object({
  content: z.string(),
  sections: z.array(z.object({ title: z.string(), summary: z.string() })).default([]),
  majorClaims: z
    .array(
      z.object({
        claim: z.string(),
        sourceStepIds: z.array(z.string()).default([]),
        evidenceRefs: z.array(z.string()).default([]),
        uncertainty: z.enum(["none", "low", "medium", "high"]).default("none"),
      }),
    )
    .default([]),
  assumptionsShown: z.array(z.string()).default([]),
});

export const verificationResultSchema = z.object({
  status: z.enum(["passed", "passed_with_warnings", "failed"]),
  claimChecks: z
    .array(
      z.object({
        claim: z.string(),
        status: z.enum(["supported", "uncertain_ok", "unsupported"]),
        supportType: z.enum([
          "activity_data",
          "statistics",
          "evidence_sample",
          "uncertain_marked",
          "unsupported",
        ]),
        supportSummary: z.string(),
      }),
    )
    .default([]),
  warnings: z.array(z.string()).default([]),
  requiredRevision: z.boolean().default(false),
});

export type Intent = z.infer<typeof intentSchema>;
export type Complexity = z.infer<typeof complexitySchema>;
export type RouteType = z.infer<typeof routeTypeSchema>;
export type PlanningResult = z.infer<typeof planningResultSchema>;
export type PlannedStep = z.infer<typeof plannedStepSchema>;
export type ExecutablePlan = z.infer<typeof executablePlanSchema>;
export type ExecutableStep = z.infer<typeof executableStepSchema>;
export type ExecutionResult = z.infer<typeof executionResultSchema>;
export type ExecutionStepResult = z.infer<typeof executionStepResultSchema>;
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;
export type FinalAnswerDraft = z.infer<typeof finalAnswerDraftSchema>;
export type VerificationResult = z.infer<typeof verificationResultSchema>;

export function validatePlanningResult(
  result: unknown,
  allowedCapabilities: string[],
): PlanningResult {
  const parsed = planningResultSchema.parse(result);
  if (parsed.customPlan) {
    const invalid = parsed.customPlan.filter(
      (step) => !allowedCapabilities.includes(step.capability),
    );
    if (invalid.length > 0) {
      throw new Error(
        `custom plan contains unsupported capabilities: ${invalid.map((s) => s.capability).join(", ")}`,
      );
    }
  }
  return parsed;
}
