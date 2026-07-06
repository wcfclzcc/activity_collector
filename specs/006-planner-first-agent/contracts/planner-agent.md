# Contracts: Planner-first Agent 架构

**Date**: 2026-06-09
**Feature**: 006-planner-first-agent

## Overview

本文档定义 Planner-first Agent 架构的内部契约。契约用于指导实现、测试和后续任务拆分，覆盖 Planner 输出、Executable Plan、Executor 结果、Synthesizer 输入输出、Verifier 输出以及聊天流事件。

## 1. Planner Contract

### Purpose

将用户问题一次性转换为结构化 Planning Result。所有涉及活动数据分析的问题都必须进入该流程。

### Input

```typescript
interface PlannerInput {
  question: string;
  conversationId: string;
  now: string; // user-local current time as ISO-like string or formatted local string
  locale: "zh-CN";
  availableCapabilities: CapabilityDescriptor[];
  availableRecipes: RecipeDescriptor[];
  recentConversation?: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
}

interface CapabilityDescriptor {
  name: string;
  description: string;
  requiredInputs: string[];
  optionalInputs: string[];
}

interface RecipeDescriptor {
  id: string;
  name: string;
  supportedIntents: string[];
  requiredParameters: string[];
  outputSections: string[];
}
```

### Output

```typescript
type Intent =
  | "quick_app_usage"
  | "quick_activity_lookup"
  | "daily_report"
  | "weekly_report"
  | "project_progress"
  | "task_review"
  | "focus_review"
  | "work_session_review"
  | "blog_draft"
  | "ad_hoc_activity_question"
  | "non_activity_chat";

type Complexity = "quick" | "recipe" | "custom" | "none";
type RouteType = "quick" | "recipe" | "custom" | "direct_answer";

interface PlanningResult {
  intent: Intent;
  complexity: Complexity;
  routeType: RouteType;
  confidence: number; // 0..1
  timeRangeHint?: string;
  target?: {
    project?: string;
    app?: string;
    topic?: string;
    keywords?: string[];
  };
  outputStyle: {
    format: "answer" | "report" | "meeting_update" | "blog_draft";
    detailLevel: "brief" | "normal" | "detailed";
    includeEvidence: boolean;
    includeScreenshots: boolean;
  };
  assumptions: string[];
  needsClarification: boolean;
  clarificationQuestion?: string;
  recipeId?: string;
  customPlan?: PlannedStep[];
}

interface PlannedStep {
  id: string;
  capability: string;
  reason: string;
  inputFrom: string[];
  expectedOutput: string;
  required: boolean;
  onFailure: "continue_with_note" | "ask_clarification" | "stop_with_error";
  limits?: Record<string, unknown>;
}
```

### Validation Rules

- `confidence` must be between 0 and 1.
- `routeType = recipe` requires `recipeId`.
- `routeType = custom` requires non-empty `customPlan`.
- `routeType = direct_answer` is allowed only for non-activity requests.
- Every `customPlan[].capability` must exist in `availableCapabilities`.
- `needsClarification = true` requires `clarificationQuestion` and must not execute activity-analysis steps before the clarification is answered.

## 2. Recipe Registry Contract

### Purpose

Provide stable routes for quick and standard tasks.

### Contract

```typescript
interface AnalysisRecipe {
  id:
    | "quick_app_usage"
    | "quick_activity_lookup"
    | "daily_report"
    | "weekly_report"
    | "project_progress"
    | "task_review"
    | "focus_review"
    | "work_session_review";
  supportedIntents: Intent[];
  requiredParameters: string[];
  optionalParameters: string[];
  steps: RecipeStep[];
  outputSections: string[];
  evidencePolicy: {
    required: boolean;
    includeScreenshotsDefault: boolean;
    minimumEvidenceItems: number;
  };
  fallbackPolicy: "continue_with_note" | "ask_clarification" | "stop_with_error";
}

interface RecipeStep {
  id: string;
  capability: string;
  input: Record<string, string>; // maps capability input names to parameter/result refs
  required: boolean;
  reason: string;
}
```

### Required Initial Recipes

- `quick_app_usage`
- `quick_activity_lookup`
- `daily_report`
- `weekly_report`
- `project_progress`
- `task_review`
- `focus_review`
- `work_session_review`

## 3. Executable Plan Contract

### Purpose

Normalize and validate Planner output before any activity-analysis capability is executed.

### Contract

```typescript
interface ExecutablePlan {
  id: string;
  source: PlanningResult;
  routeType: RouteType;
  resolvedParameters: {
    timeRangeHint?: string;
    defaultRecentDays?: number;
    target?: PlanningResult["target"];
    outputStyle: PlanningResult["outputStyle"];
  };
  assumptions: string[];
  steps: ExecutableStep[];
  validationStatus: "valid" | "invalid" | "needs_clarification";
  validationErrors: string[];
}

interface ExecutableStep {
  id: string;
  capability: string;
  input: Record<string, unknown>;
  inputRefs?: Record<string, string>;
  required: boolean;
  reason: string;
  onFailure: "continue_with_note" | "ask_clarification" | "stop_with_error";
}
```

### Validation Rules

- Only `validationStatus = valid` plans are executable.
- Required inputs must be literal values or resolvable `inputRefs`.
- Capabilities must be from the allowed capability registry.
- Route type must match source complexity, except `quick` can be backed by a recipe optimized for quick answers.

## 4. Executor Contract

### Purpose

Execute a valid plan against allowed analysis capabilities and record each step state.

### Input

```typescript
interface ExecutorInput {
  plan: ExecutablePlan;
  context: {
    conversationId: string;
    now: string;
  };
}
```

### Output

```typescript
interface ExecutionResult {
  id: string;
  planId: string;
  status: "completed" | "partial" | "failed" | "skipped";
  stepResults: ExecutionStepResult[];
  dataCoverage?: {
    start?: string;
    end?: string;
    label?: string;
    rawEvents?: number;
    interactionEvents?: number;
    frames?: number;
  };
  evidence: EvidenceItem[];
  warnings: string[];
}

interface ExecutionStepResult {
  stepId: string;
  capability: string;
  status: "completed" | "failed" | "skipped";
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  error?: string;
  durationMs?: number;
}

interface EvidenceItem {
  type: "timeline" | "statistics" | "screenshot" | "activity_segment" | "text_context";
  summary: string;
  timeRange?: string;
  sourceRef?: string;
  thumbnailUrl?: string | null;
}
```

### Failure Rules

- Required step failure with `stop_with_error` yields `status = failed`.
- Required step failure with `continue_with_note` yields `status = partial` and a warning.
- Optional step failure does not prevent final synthesis but must be listed in warnings.

## 5. Synthesizer Contract

### Purpose

Generate final Chinese answer from question, Planning Result, Execution Result and output style.

### Input

```typescript
interface SynthesisInput {
  question: string;
  planning: PlanningResult;
  executablePlan: ExecutablePlan;
  execution?: ExecutionResult;
  locale: "zh-CN";
}
```

### Output

```typescript
interface FinalAnswerDraft {
  content: string; // Markdown Chinese answer
  sections: Array<{
    title: string;
    summary: string;
  }>;
  majorClaims: Array<{
    claim: string;
    sourceStepIds: string[];
    evidenceRefs: string[];
    uncertainty: "none" | "low" | "medium" | "high";
  }>;
  assumptionsShown: string[];
}
```

### Rules

- Output must be Chinese.
- Local time returned by activity capabilities must not be reinterpreted as another timezone.
- Any assumption used by Planner that affects answer meaning must be shown or summarized.
- If execution status is `partial`, the answer must include the missing/failed data impact.

## 6. Verifier Contract

### Purpose

Check whether major claims in Final Answer Draft are supported by Execution Result or clearly marked uncertain.

### Input

```typescript
interface VerificationInput {
  draft: FinalAnswerDraft;
  execution?: ExecutionResult;
  planning: PlanningResult;
}
```

### Output

```typescript
interface VerificationResult {
  status: "passed" | "passed_with_warnings" | "failed";
  claimChecks: Array<{
    claim: string;
    status: "supported" | "uncertain_ok" | "unsupported";
    supportType: "activity_data" | "statistics" | "evidence_sample" | "uncertain_marked" | "unsupported";
    supportSummary: string;
  }>;
  warnings: string[];
  requiredRevision: boolean;
}
```

### Rules

- Unsupported major claims require revision before final response unless they are removed.
- Claims marked uncertain may pass when the answer clearly explains data limitations.
- Verification warnings should be preserved for tests and optional debug display.

## 7. Chat Stream Event Contract

### Purpose

Allow UI/history to observe the new stages without requiring raw internal logs.

### Events

```typescript
type PlannerAgentEvent =
  | { type: "planning"; content: string }
  | { type: "plan"; plan: PlanningResult }
  | { type: "plan_step"; stepId: string; status: "queued" | "running" | "completed" | "failed"; summary?: string }
  | { type: "tool_call"; toolName: string; input: Record<string, unknown> }
  | { type: "tool_result"; toolName: string; output: Record<string, unknown> }
  | { type: "synthesis"; content: string }
  | { type: "verification"; result: VerificationResult }
  | { type: "answer"; content: string };
```

### Compatibility Rules

- Existing final answer behavior must remain available to chat UI.
- Existing tool call/result events may continue, but new planning and verification events should be representable in history/debug views.
- If the UI does not render `plan` or `verification` events yet, the final answer must still be correct and complete.

## 8. Test Fixture Contract

### Purpose

Support measurable success criteria with repeatable validation questions.

### Contract

```typescript
interface PlannerTestCase {
  id: string;
  question: string;
  expectedIntent: Intent;
  expectedComplexity: Complexity;
  expectedRouteType: RouteType;
  expectedRecipeId?: string;
  requiredParameters?: string[];
  mustClarify?: boolean;
}
```

### Minimum Fixture Coverage

- 10 quick questions
- 10 standard recipe questions
- 10 custom/complex questions
- 3 clarification-required questions
- 3 non-activity direct-answer questions
