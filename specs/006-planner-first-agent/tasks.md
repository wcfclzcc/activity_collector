# Tasks: Planner-first Agent 架构

**Input**: Design documents from `/specs/006-planner-first-agent/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/planner-agent.md](contracts/planner-agent.md), [quickstart.md](quickstart.md)

**Tests**: Included because the specification defines measurable planner-route accuracy, report-structure consistency, clarification behavior, and evidence-coverage outcomes that require repeatable validation.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare shared files, fixtures, and type boundaries for Planner-first Agent work.

- [X] T001 Create planner-first feature test fixture directory in apps/web/lib/ai/__fixtures__/planner-cases.ts
- [X] T002 Create AI stage test directory structure in apps/web/lib/ai/__tests__/planner-first.test.ts
- [X] T003 [P] Add contract notes for supported planner routes in apps/web/lib/ai/README.md
- [X] T004 [P] Add quickstart validation notes for this feature in apps/web/README.md

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core schemas, route registry, capability registry, and persistence helpers that all user stories depend on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T005 Define PlanningResult, PlannedStep, ExecutablePlan, ExecutionResult, FinalAnswerDraft, and VerificationResult Zod schemas in apps/web/lib/ai/plan-schema.ts
- [X] T006 Define TypeScript types inferred from plan-schema.ts in apps/web/lib/ai/plan-schema.ts
- [X] T007 Create allowed capability descriptors from existing tool definitions in apps/web/lib/ai/capabilities.ts
- [X] T008 Create recipe descriptor types and shared route constants in apps/web/lib/ai/recipes.ts
- [X] T009 Implement plan validation helper for recipeId, customPlan, confidence, routeType, and allowed capabilities in apps/web/lib/ai/plan-schema.ts
- [X] T010 Create execution result summary helpers in apps/web/lib/ai/execution-summary.ts
- [X] T011 Add planning/execution/verification message type constants in apps/web/types/conversation.ts
- [X] T012 Update conversation persistence helpers to save planning, plan_step, synthesis, and verification messages in apps/web/lib/db/queries.ts
- [X] T013 Refactor apps/web/lib/ai/agent.ts to initialize shared ToolContext once and expose it to new Planner/Executor stages
- [X] T014 Add unit tests for schema validation and invalid plan rejection in apps/web/lib/ai/__tests__/plan-schema.test.ts

**Checkpoint**: Foundation ready - user story implementation can now begin in priority order or in parallel where marked.

---

## Phase 3: User Story 1 - 简单活动问题快速回答 (Priority: P1) 🎯 MVP

**Goal**: Simple activity questions enter unified Planner, route to quick plans, execute only necessary analysis, and return concise Chinese answers.

**Independent Test**: Ask “今天用了多久 VSCode？” and verify a Planning Result is created with `routeType=quick`, only necessary activity statistics are collected, and the final Chinese answer is concise and excludes full report sections.

### Tests for User Story 1

- [X] T015 [P] [US1] Add 10 quick activity question fixtures with expected intent, complexity, routeType, and target fields in apps/web/lib/ai/__fixtures__/planner-cases.ts
- [X] T016 [P] [US1] Add planner unit tests for quick app/time questions in apps/web/lib/ai/__tests__/planner.test.ts
- [X] T017 [P] [US1] Add executor route tests ensuring quick plans avoid full report steps in apps/web/lib/ai/__tests__/executor.test.ts
- [X] T018 [P] [US1] Add quick-answer synthesis tests for concise Chinese output in apps/web/lib/ai/__tests__/synthesizer.test.ts

### Implementation for User Story 1

- [X] T019 [US1] Implement unified Planner prompt and structured output call for quick activity questions in apps/web/lib/ai/planner.ts
- [X] T020 [US1] Implement quick_app_usage and quick_activity_lookup recipes in apps/web/lib/ai/recipes.ts
- [X] T021 [US1] Implement buildExecutablePlan for quick routes in apps/web/lib/ai/executor.ts
- [X] T022 [US1] Implement quick route execution for resolve_time_range, get_top_windows, and get_timeline capabilities in apps/web/lib/ai/executor.ts
- [X] T023 [US1] Implement concise answer synthesis for quick routes in apps/web/lib/ai/synthesizer.ts
- [X] T024 [US1] Integrate Planner → Executor → Synthesizer quick route in apps/web/lib/ai/agent.ts
- [X] T025 [US1] Persist quick route planning and step summaries through createMessage in apps/web/lib/ai/agent.ts
- [X] T026 [US1] Update chat route handling to preserve streamable final answer for quick routes in apps/web/app/(chat)/api/chat/route.ts

**Checkpoint**: User Story 1 is independently functional and forms the MVP.

---

## Phase 4: User Story 2 - 标准报告使用固定分析配方 (Priority: P1)

**Goal**: Daily reports, weekly reports, project progress, task review, focus review, and work-session review use stable system-owned recipes selected by Planner.

**Independent Test**: Ask “生成今天日报” and “总结这周 activity_collector 的项目进度”; verify Planner selects `routeType=recipe`, the correct recipeId, stable output sections, and at least one data/evidence basis.

### Tests for User Story 2

- [X] T027 [P] [US2] Add 10 standard report fixtures with expected recipeId and required output sections in apps/web/lib/ai/__fixtures__/planner-cases.ts
- [X] T028 [P] [US2] Add recipe selection tests for daily_report, weekly_report, project_progress, task_review, focus_review, and work_session_review in apps/web/lib/ai/__tests__/planner.test.ts
- [X] T029 [P] [US2] Add recipe registry tests for required parameters, steps, outputSections, and evidencePolicy in apps/web/lib/ai/__tests__/recipes.test.ts
- [X] T030 [P] [US2] Add standard report structure tests for synthesizer output in apps/web/lib/ai/__tests__/synthesizer.test.ts

### Implementation for User Story 2

- [X] T031 [US2] Implement daily_report recipe with profile, timeline, top windows, evidence, and report sections in apps/web/lib/ai/recipes.ts
- [X] T032 [US2] Implement weekly_report recipe with date range, timeline, top windows, evidence, and report sections in apps/web/lib/ai/recipes.ts
- [X] T033 [US2] Implement project_progress recipe with project keywords, filtered timeline, evidence, and progress sections in apps/web/lib/ai/recipes.ts
- [X] T034 [US2] Implement task_review recipe with timeline, task detection, evidence, and open-task sections in apps/web/lib/ai/recipes.ts
- [X] T035 [US2] Implement focus_review and work_session_review recipes with timeline, focus/context analysis, evidence, and review sections in apps/web/lib/ai/recipes.ts
- [X] T036 [US2] Extend Planner to select standard recipeId and extract required parameters in apps/web/lib/ai/planner.ts
- [X] T037 [US2] Extend buildExecutablePlan to expand standard recipes into executable steps in apps/web/lib/ai/executor.ts
- [X] T038 [US2] Implement recipe execution dependency resolution for prior step outputs in apps/web/lib/ai/executor.ts
- [X] T039 [US2] Implement standard report synthesis with stable sections and evidence summaries in apps/web/lib/ai/synthesizer.ts
- [X] T040 [US2] Integrate recipe routes into apps/web/lib/ai/agent.ts while preserving existing conversation completion behavior

**Checkpoint**: User Stories 1 and 2 are both independently functional.

---

## Phase 5: User Story 3 - 复杂复盘生成自定义分析计划 (Priority: P2)

**Goal**: Complex multi-objective review questions generate validated custom plans, execute step-by-step, and produce evidence-aware review answers.

**Independent Test**: Ask “复盘最近三天 activity_collector 为什么进展慢，区分开发、调试、查资料和配置环境，还要指出阻塞点”; verify custom plan steps, allowed-capability validation, execution statuses, evidence/warnings, and uncertainty markings.

### Tests for User Story 3

- [X] T041 [P] [US3] Add 10 complex review fixtures with expected custom route and required planned capability coverage in apps/web/lib/ai/__fixtures__/planner-cases.ts
- [X] T042 [P] [US3] Add custom plan validation tests for allowed capabilities, required fields, and failure policies in apps/web/lib/ai/__tests__/plan-schema.test.ts
- [X] T043 [P] [US3] Add executor tests for partial execution warnings and required-step failures in apps/web/lib/ai/__tests__/executor.test.ts
- [X] T044 [P] [US3] Add complex review synthesis tests for activity category separation and blocker uncertainty in apps/web/lib/ai/__tests__/synthesizer.test.ts

### Implementation for User Story 3

- [X] T045 [US3] Extend Planner to produce customPlan steps for complex multi-goal activity analysis in apps/web/lib/ai/planner.ts
- [X] T046 [US3] Implement custom plan normalization and validation in apps/web/lib/ai/executor.ts
- [X] T047 [US3] Implement custom step execution with inputRefs, required flags, and onFailure behavior in apps/web/lib/ai/executor.ts
- [X] T048 [US3] Implement execution warnings for missing data, unsupported outputs, and partial completion in apps/web/lib/ai/execution-summary.ts
- [X] T049 [US3] Implement complex review synthesis for activity categories, blockers, evidence, and uncertainty in apps/web/lib/ai/synthesizer.ts
- [X] T050 [US3] Integrate custom route execution into apps/web/lib/ai/agent.ts with step status persistence

**Checkpoint**: Complex review requests are independently functional after Foundational phase.

---

## Phase 6: User Story 4 - 规划结果可解释和可纠错 (Priority: P3)

**Goal**: Users and developers can inspect planning summaries, see assumptions and evidence strategy, and correct planning mistakes through follow-up messages.

**Independent Test**: View a planning summary after an activity-analysis answer, then provide a correction such as “不是这个项目，是 activity_collector”; verify replanning uses the correction and updates the final answer.

### Tests for User Story 4

- [X] T051 [P] [US4] Add planning summary rendering tests in apps/web/components/chat/__tests__/messages.test.tsx
- [X] T052 [P] [US4] Add replanning tests for corrected target project and corrected time range in apps/web/lib/ai/__tests__/planner.test.ts
- [X] T053 [P] [US4] Add verifier tests for supported, uncertain_ok, and unsupported claim states in apps/web/lib/ai/__tests__/verifier.test.ts

### Implementation for User Story 4

- [X] T054 [US4] Implement planning summary formatter with intent, complexity, target, route, assumptions, and evidence strategy in apps/web/lib/ai/planning-summary.ts
- [X] T055 [US4] Implement verifier claim checks for majorClaims against execution evidence in apps/web/lib/ai/verifier.ts
- [X] T056 [US4] Integrate Synthesizer → Verifier revision flow in apps/web/lib/ai/agent.ts
- [X] T057 [US4] Persist verification result messages in apps/web/lib/ai/agent.ts
- [X] T058 [US4] Render planning and verification summaries in chat messages when present in apps/web/components/chat/messages.tsx
- [X] T059 [US4] Use previous conversation context for correction-aware replanning in apps/web/lib/ai/planner.ts
- [X] T060 [US4] Update conversation history loading to include planning and verification message types in apps/web/lib/db/queries.ts

**Checkpoint**: Planning summaries, verification summaries, and correction-aware replanning are functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Validate success criteria, improve robustness, and remove obsolete pure tool-loop behavior.

- [X] T061 [P] Add 30-question fixture validation runner covering SC-001 in apps/web/lib/ai/__tests__/planner-fixtures.test.ts
- [X] T062 [P] Add quickstart scenario regression tests for clarification, non-activity chat, and evidence gaps in apps/web/lib/ai/__tests__/quickstart-scenarios.test.ts
- [X] T063 Update apps/web/lib/ai/prompts.ts to separate planner, synthesis, and verifier prompt text
- [X] T064 Remove obsolete prompt instructions that force direct tool-loop sequencing from apps/web/lib/ai/prompts.ts
- [X] T065 Audit apps/web/lib/ai/agent.ts for duplicated inline tool definitions and route all execution through apps/web/lib/tools/index.ts where compatible
- [X] T066 Run npm --prefix apps/web run test and fix failures in apps/web/lib/ai/__tests__/
- [X] T067 Run npm --prefix apps/web run check and fix Biome issues in apps/web/lib/ai/
- [X] T068 Run npm run typecheck and fix TypeScript errors in apps/web/ and apps/desktop/
- [X] T069 Update docs in specs/006-planner-first-agent/quickstart.md with any implementation-specific validation notes discovered during testing

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion; blocks all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational; MVP scope
- **User Story 2 (Phase 4)**: Depends on Foundational; can start after recipe types exist, but should integrate cleanly with US1
- **User Story 3 (Phase 5)**: Depends on Foundational; can start after custom plan validation exists
- **User Story 4 (Phase 6)**: Depends on Foundational; verifier pieces depend on synthesis outputs from prior stories
- **Polish (Phase 7)**: Depends on selected user stories being complete

### User Story Dependencies

- **US1 (P1)**: MVP; no dependency on other user stories after Foundation
- **US2 (P1)**: Can be implemented after Foundation; benefits from US1 integration patterns but remains independently testable
- **US3 (P2)**: Can be implemented after Foundation; depends on custom plan schema validation from Foundation
- **US4 (P3)**: Can be implemented after Foundation; verification/replanning value is highest after US1-US3 routes exist

### Within Each User Story

- Fixture/test tasks first, and they should fail before implementation
- Planner/recipe/schema changes before Executor changes
- Executor changes before Synthesizer changes
- Synthesizer changes before Verifier and UI display changes
- Integration in apps/web/lib/ai/agent.ts after module-level behavior works

## Parallel Opportunities

- T003 and T004 can run in parallel after T001/T002 are started
- T015-T018 can run in parallel for US1 test coverage
- T027-T030 can run in parallel for US2 test coverage
- T041-T044 can run in parallel for US3 test coverage
- T051-T053 can run in parallel for US4 test coverage
- After Phase 2, US1 and US2 can be developed by separate agents if file ownership is coordinated around apps/web/lib/ai/planner.ts and apps/web/lib/ai/agent.ts
- Polish test tasks T061 and T062 can run in parallel before final command validation tasks T066-T068

## Parallel Example: User Story 1

```bash
# Parallel test preparation for US1:
Task: "Add 10 quick activity question fixtures with expected intent, complexity, routeType, and target fields in apps/web/lib/ai/__fixtures__/planner-cases.ts"
Task: "Add planner unit tests for quick app/time questions in apps/web/lib/ai/__tests__/planner.test.ts"
Task: "Add executor route tests ensuring quick plans avoid full report steps in apps/web/lib/ai/__tests__/executor.test.ts"
Task: "Add quick-answer synthesis tests for concise Chinese output in apps/web/lib/ai/__tests__/synthesizer.test.ts"
```

## Parallel Example: User Story 2

```bash
# Parallel test preparation for US2:
Task: "Add 10 standard report fixtures with expected recipeId and required output sections in apps/web/lib/ai/__fixtures__/planner-cases.ts"
Task: "Add recipe selection tests for daily_report, weekly_report, project_progress, task_review, focus_review, and work_session_review in apps/web/lib/ai/__tests__/planner.test.ts"
Task: "Add recipe registry tests for required parameters, steps, outputSections, and evidencePolicy in apps/web/lib/ai/__tests__/recipes.test.ts"
Task: "Add standard report structure tests for synthesizer output in apps/web/lib/ai/__tests__/synthesizer.test.ts"
```

## Parallel Example: User Story 3

```bash
# Parallel test preparation for US3:
Task: "Add 10 complex review fixtures with expected custom route and required planned capability coverage in apps/web/lib/ai/__fixtures__/planner-cases.ts"
Task: "Add custom plan validation tests for allowed capabilities, required fields, and failure policies in apps/web/lib/ai/__tests__/plan-schema.test.ts"
Task: "Add executor tests for partial execution warnings and required-step failures in apps/web/lib/ai/__tests__/executor.test.ts"
Task: "Add complex review synthesis tests for activity category separation and blocker uncertainty in apps/web/lib/ai/__tests__/synthesizer.test.ts"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational schemas, registries, and persistence boundaries
3. Complete Phase 3: User Story 1 quick route
4. **STOP and VALIDATE**: Run quick app usage scenario from quickstart.md
5. Confirm quick questions create Planning Result and avoid full report workflows

### Incremental Delivery

1. Setup + Foundational → shared Planner-first skeleton ready
2. US1 → quick questions work independently as MVP
3. US2 → standard reports become stable recipe-driven flows
4. US3 → complex reviews use validated custom plans
5. US4 → planning summaries, verification summaries, and correction-aware replanning improve trust and debugging
6. Polish → fixture validation, quickstart regression, prompt cleanup, and command validation

### Validation Commands

```bash
npm --prefix apps/web run test
npm --prefix apps/web run check
npm run typecheck
```

Do not start the development server without explicit user permission.

## Notes

- [P] tasks use different files or can be done without depending on incomplete tasks.
- Story labels map to user stories from spec.md.
- Each story phase includes its own independent test criteria.
- Commit after each phase or logical group if using the optional git hook.
- Keep tools focused on factual data retrieval; keep planning, execution, synthesis, and verification in dedicated AI-stage modules.
