# Data Model: Planner-first Agent 架构

**Date**: 2026-06-09
**Feature**: 006-planner-first-agent

## Overview

本功能的数据模型描述活动分析请求在 Planner-first Agent 架构中的核心概念：用户问题、规划结果、分析配方、自定义计划、执行结果、最终回答和证据检查结果。模型重点服务可执行规划、受控执行、可解释回答和可测试记录。

## Entity: User Question

**Represents**: 用户输入的自然语言请求。

**Fields**:

- `id`: 唯一问题/消息标识
- `conversationId`: 所属对话标识
- `text`: 用户原始问题文本
- `createdAt`: 提问时间
- `isActivityAnalysisCandidate`: 是否可能涉及活动数据分析
- `rawHints`: 从文本中可直接识别的显式提示，例如时间、项目、应用、输出格式

**Relationships**:

- One User Question has zero or one Planning Result
- One User Question has zero or one Final Answer

**Validation rules**:

- `text` must be non-empty before planning
- Pure chat or capability questions may set `isActivityAnalysisCandidate` to false and skip activity-analysis planning

## Entity: Planning Result

**Represents**: Planner 对用户问题的一次性理解和路线选择结果。

**Fields**:

- `id`: 唯一规划标识
- `questionId`: 关联 User Question
- `intent`: Canonical intent, e.g. `quick_app_usage`, `daily_report`, `weekly_report`, `project_progress`, `task_review`, `focus_review`, `work_session_review`, `ad_hoc_activity_question`, `non_activity_chat`
- `complexity`: `quick` | `recipe` | `custom` | `none`
- `routeType`: `quick` | `recipe` | `custom` | `direct_answer`
- `timeRangeHint`: 用户表达的时间范围提示
- `target`: 目标项目、应用、主题、关键词等
- `outputStyle`: 输出格式、详细程度、是否包含证据、是否包含截图证据
- `assumptions`: Planner 使用的默认假设
- `confidence`: Planner 对意图和路线判断的置信度
- `needsClarification`: 是否需要用户澄清
- `clarificationQuestion`: 需要澄清时展示给用户的问题
- `recipeId`: routeType 为 `recipe` 或部分 `quick` 时选中的配方标识
- `customPlan`: routeType 为 `custom` 时的步骤集合
- `createdAt`: 规划生成时间

**Relationships**:

- Belongs to one User Question
- References zero or one Analysis Recipe
- Owns zero or one Custom Plan
- Produces one Executable Plan after validation

**Validation rules**:

- Activity-analysis requests must have `complexity` in `quick`, `recipe`, or `custom`
- Non-activity questions must use `routeType = direct_answer`
- `confidence` must be between 0 and 1
- `needsClarification = true` requires `clarificationQuestion`
- `customPlan` is required when `routeType = custom`
- `recipeId` is required when `routeType = recipe`

## Entity: Analysis Recipe

**Represents**: 标准任务对应的系统内置分析配方。

**Fields**:

- `id`: 配方标识，例如 `quick_app_usage`, `daily_report`, `weekly_report`, `project_progress`, `task_review`, `focus_review`, `work_session_review`
- `name`: 用户可理解的配方名称
- `supportedIntents`: 可使用该配方的 intent 列表
- `requiredParameters`: 必需参数，例如时间范围、项目关键词、目标应用
- `optionalParameters`: 可选参数，例如证据数量、详细程度、输出格式
- `steps`: 受控步骤列表
- `outputSections`: 标准报告应包含的小节
- `evidencePolicy`: 证据采集和展示策略
- `fallbackPolicy`: 数据缺失或步骤失败时的处理方式

**Relationships**:

- One Analysis Recipe can be referenced by many Planning Results
- One Analysis Recipe produces one Executable Plan per request

**Validation rules**:

- Each recipe step must reference an allowed capability
- Required parameters must be satisfied by extracted user input, defaults, or clarification
- Standard report recipes must define stable output sections

## Entity: Custom Plan

**Represents**: 复杂任务对应的自定义分析路线。

**Fields**:

- `id`: 自定义计划标识
- `planningResultId`: 关联 Planning Result
- `steps`: 自定义步骤列表
- `goalSummary`: 计划目标摘要
- `riskNotes`: 可能影响结果质量的风险或不确定性

### Custom Plan Step

**Fields**:

- `id`: 步骤标识
- `capability`: 要使用的受控分析能力
- `reason`: 为什么需要该步骤
- `inputFrom`: 输入来源，例如用户问题、前序步骤或解析后的时间范围
- `expectedOutput`: 该步骤预期产出的信息
- `required`: 是否为必需步骤
- `onFailure`: `continue_with_note` | `ask_clarification` | `stop_with_error`
- `limits`: 可选的数量、时间或范围限制

**Relationships**:

- Belongs to one Planning Result
- Produces Execution Step Results when executed

**Validation rules**:

- Each step must reference an allowed capability
- Required steps cannot depend on missing parameters unless clarification has been resolved
- Optional steps must define failure behavior

## Entity: Executable Plan

**Represents**: 经过校验、可执行的最终计划。

**Fields**:

- `id`: 可执行计划标识
- `planningResultId`: 来源 Planning Result
- `routeType`: `quick` | `recipe` | `custom` | `direct_answer`
- `resolvedParameters`: 已解析和默认化的参数
- `steps`: 可执行步骤列表
- `assumptions`: 生效假设
- `validationStatus`: `valid` | `invalid` | `needs_clarification`
- `validationErrors`: 校验失败原因

**Relationships**:

- Created from one Planning Result
- Produces one Execution Result unless direct answer or clarification is needed

**Validation rules**:

- `validationStatus = valid` is required before executing activity-analysis steps
- All step capabilities must be allowed
- All required parameters must be available

## Entity: Execution Result

**Represents**: Executor 按计划执行后的结果集合。

**Fields**:

- `id`: 执行结果标识
- `executablePlanId`: 关联 Executable Plan
- `status`: `completed` | `partial` | `failed` | `skipped`
- `stepResults`: 每个步骤的执行摘要
- `dataCoverage`: 活动数据覆盖范围和数据量摘要
- `evidence`: 证据样本集合
- `warnings`: 数据缺失、步骤失败或低置信度提醒
- `createdAt`: 执行完成时间

### Execution Step Result

**Fields**:

- `stepId`: 对应可执行步骤
- `capability`: 实际使用的能力
- `status`: `completed` | `failed` | `skipped`
- `inputSummary`: 输入摘要
- `outputSummary`: 输出摘要
- `error`: 失败信息
- `durationMs`: 步骤耗时

**Relationships**:

- Belongs to one Executable Plan
- Feeds one Final Answer
- Feeds one Verification Result

**Validation rules**:

- Required step failure makes overall status `partial` or `failed`
- Optional step failure may keep status `completed` with warning
- Execution results should avoid storing unnecessary raw sensitive data when summary is sufficient

## Entity: Final Answer

**Represents**: 面向用户的中文回答。

**Fields**:

- `id`: 回答标识
- `questionId`: 关联 User Question
- `planningResultId`: 关联 Planning Result
- `executionResultId`: 关联 Execution Result when applicable
- `content`: Markdown 中文回答
- `sections`: 回答小节摘要
- `assumptionsShown`: 回答中披露的假设
- `uncertaintyNotes`: 不确定性标注
- `createdAt`: 回答生成时间

**Relationships**:

- Belongs to one User Question
- Uses one Planning Result
- Usually uses one Execution Result
- Has one Verification Result

**Validation rules**:

- Activity-analysis final answers must be Chinese
- Major claims must be supported by Execution Result or marked uncertain
- Local activity time should be presented in user-local time expression

## Entity: Verification Result

**Represents**: 对最终回答中主要结论证据覆盖和不确定性的检查记录。

**Fields**:

- `id`: 检查结果标识
- `finalAnswerId`: 关联 Final Answer
- `status`: `passed` | `passed_with_warnings` | `failed`
- `claimChecks`: 主要结论检查列表
- `coverageSummary`: 证据覆盖摘要
- `warnings`: 证据不足、数据缺口或表述过度确定的提醒
- `createdAt`: 检查完成时间

### Claim Check

**Fields**:

- `claim`: 被检查的主要结论摘要
- `supportType`: `activity_data` | `statistics` | `evidence_sample` | `uncertain_marked` | `unsupported`
- `supportSummary`: 支撑来源摘要
- `status`: `supported` | `uncertain_ok` | `unsupported`

**Relationships**:

- Belongs to one Final Answer
- References Execution Result evidence and summaries

**Validation rules**:

- Any `unsupported` major claim should trigger warning or answer revision
- Verification status must be stored or surfaced for testing

## State Transitions

### Activity-analysis request lifecycle

```text
User Question
  → Planning Result
  → Executable Plan
  → Execution Result
  → Final Answer
  → Verification Result
```

### Clarification lifecycle

```text
User Question
  → Planning Result(needsClarification)
  → Clarification Answer
  → Planning Result(replanned)
  → Executable Plan
```

### Non-activity request lifecycle

```text
User Question
  → Planning Result(routeType=direct_answer) or pre-route direct answer
  → Final Answer
```

## Scale Assumptions

- Single active user per local installation
- One Planning Result per user question, with replanning possible after user correction
- Standard validation set initially includes at least 30 representative activity-analysis questions
- Execution summaries should be compact enough to support conversation history without storing full raw activity snapshots
