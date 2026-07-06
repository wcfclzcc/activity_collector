# Implementation Plan: Planner-first Agent 架构

**Branch**: `006-planner-agent-architecture` | **Date**: 2026-06-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/006-planner-first-agent/spec.md`

## Summary

为当前 AI 活动分析系统引入 Planner-first Agent 架构：所有涉及活动数据分析的问题先进入统一 Planner，一次性识别意图、复杂度、关键参数和执行路线；简单问题走 quick route，标准任务走固定 recipe，复杂任务走已校验的 custom plan；Executor 按计划调用受控分析能力，Synthesizer 基于执行结果生成中文回答，Verifier 检查证据覆盖和不确定性。

## Technical Context

**Language/Version**: TypeScript 5.6+, React 19, Next.js 16

**Primary Dependencies**: AI SDK 6, OpenAI-compatible model provider, Zod, better-sqlite3, Vitest, Biome

**Storage**: Existing local SQLite conversation/activity data plus optional structured planning/execution metadata in conversation messages or related records

**Testing**: Vitest for unit tests and integration-style route/agent tests; Biome for lint/format checks

**Target Platform**: Windows 10/11 local desktop/web app runtime

**Project Type**: Web application inside a desktop activity-analysis product

**Performance Goals**: Simple activity questions return core answer within 5 seconds; standard reports include required sections in 95% of validation cases; classifier/route accuracy reaches 90%+ across a 30-question fixture set

**Constraints**: All activity-analysis requests must pass through unified Planner; no new activity collection source is required; pure chat/system-capability questions should skip activity analysis planning; final answers must be Chinese and use local-time activity data

**Scale/Scope**: Single-user local activity analysis; initial scope covers quick app/time questions, daily/weekly reports, project progress, task review, focus review, and work-session review

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Constitution file not present; no project-specific governance gates to evaluate.
- [x] Scope aligns with existing local single-user activity analysis product.
- [x] No destructive or outward-facing behavior introduced.
- [x] No new data collection source introduced; feature reorganizes analysis flow over existing data.

## Project Structure

### Documentation (this feature)

```text
specs/006-planner-first-agent/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── planner-agent.md # Planner/Executor/Synthesizer/Verifier contracts
└── tasks.md             # Phase 2 output (/speckit-tasks command)
```

### Source Code (repository root)

```text
apps/web/
├── app/(chat)/api/chat/
│   └── route.ts              # Chat entrypoint routes questions into runAgent
├── lib/ai/
│   ├── agent.ts              # Current agent entrypoint; orchestrates new stages
│   ├── plan-schema.ts        # PlanningResult, ExecutablePlan, verification schemas
│   ├── planner.ts            # Unified Planner for activity-analysis requests
│   ├── recipes.ts            # quick and standard task recipes
│   ├── executor.ts           # Executes validated plans against allowed capabilities
│   ├── synthesizer.ts        # Produces final Chinese answers from plan/results
│   ├── verifier.ts           # Checks evidence coverage and uncertainty markings
│   ├── prompts.ts            # Planner/synthesis/verifier prompts
│   ├── models.ts             # Existing model provider access
│   └── llm-config.ts         # Existing LLM configuration
├── lib/tools/
│   ├── index.ts              # Existing tool registry and handlers
│   └── *.ts                  # Existing activity-analysis capabilities
├── lib/db/
│   ├── schema.ts             # Conversation/message metadata if persistence expands
│   └── queries.ts            # Save planning/execution/verification records
├── types/
│   ├── tools.ts              # Existing tool definitions and context
│   └── conversation.ts       # UI message/history types if metadata is surfaced
└── components/chat/
    └── messages.tsx          # Optional display of planning/evidence summaries
```

**Structure Decision**: Implement the feature inside the existing `apps/web/lib/ai` and `apps/web/lib/tools` architecture. Keep tools as factual data capabilities and move route selection, execution control, synthesis, and verification into dedicated AI-stage modules. Avoid introducing a separate agent framework or modifying the collector data source.

## Phase 0: Research Summary

Research decisions are captured in [research.md](research.md):

1. Unified Planner entry for all activity-analysis requests.
2. Structured Planning Result with `quick`, `recipe`, and `custom` routing.
3. System-owned standard recipes selected by Planner.
4. Custom plans validated against allowed capabilities.
5. Synthesizer and Verifier separated for answer quality and evidence checks.
6. Planning/execution/verification metadata recorded for observability.
7. Existing Web AI stack reused; no new activity collection source.

## Phase 1: Design Summary

Design artifacts generated:

- [data-model.md](data-model.md) defines User Question, Planning Result, Analysis Recipe, Custom Plan, Execution Result, Final Answer, and Verification Result.
- [contracts/planner-agent.md](contracts/planner-agent.md) defines internal contracts for planner output, executable plans, route behavior, execution records, synthesis input/output, verification output, and chat stream events.
- [quickstart.md](quickstart.md) defines validation scenarios and expected behavior for quick, recipe, custom, clarification, evidence, and non-activity requests.

## Constitution Check (Post-Design)

- [x] No constitution file present; no unresolved governance gates.
- [x] Design preserves single-user local analysis scope.
- [x] Design avoids adding data collection sources or external publishing behavior.
- [x] Design artifacts resolve all planning unknowns and contain no `NEEDS CLARIFICATION` markers.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

无宪法违规，无需填写。
