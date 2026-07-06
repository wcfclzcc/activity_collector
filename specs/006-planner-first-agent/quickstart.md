# Quickstart: Planner-first Agent 架构

**Date**: 2026-06-09
**Feature**: 006-planner-first-agent

## Purpose

本 quickstart 用于验证 Planner-first Agent 架构是否满足规格：所有活动数据分析请求先进入统一 Planner；简单问题走 quick route；标准任务走固定 recipe；复杂任务走 custom plan；最终回答基于执行结果并经过证据检查。

## Prerequisites

- Web app dependencies installed
- Existing activity database/captures available or seeded test data available
- LLM configuration present for the analysis system
- Current feature artifacts available under `specs/006-planner-first-agent/`

## Suggested Commands

```bash
npm --prefix apps/web run test
npm --prefix apps/web run check
npm run typecheck
```

> 不要在未获得用户许可的情况下启动开发服务器。需要人工观察 UI 时，再由用户确认后运行相关 dev 命令。

## Implementation Validation Notes

- Planner fixture validation is implemented in `apps/web/lib/ai/__tests__/planner-fixtures.test.ts` and covers the 30 quick/recipe/custom activity-analysis questions required by SC-001.
- Quickstart regression coverage is implemented in `apps/web/lib/ai/__tests__/quickstart-scenarios.test.ts` for clarification-required prompts, non-activity direct answers, complex custom routing, and unsupported-claim evidence gaps.
- Correction-aware replanning is covered in `apps/web/lib/ai/__tests__/planner.test.ts` for corrected target project and corrected time range follow-ups.
- `npm --prefix apps/web run test -- --run` and `npm run typecheck` passed during validation. `npm --prefix apps/web run check` currently reports pre-existing project-wide Biome issues outside the planner-first AI files; the changed AI/chat test subset passes `cd apps/web && npm exec biome check lib/ai components/chat/__tests__`.

## Validation Scenario 1: Quick App Usage

**Question**:

```text
今天用了多久 VSCode？
```

**Expected planning**:

- `routeType`: `quick`
- `complexity`: `quick`
- Target app includes VSCode/Code
- Time range hint is today
- No standard report recipe sections are requested

**Expected execution**:

- Resolve time range
- Collect only necessary app/window or timeline statistics
- Avoid full daily report workflow

**Expected answer**:

- Chinese concise answer
- Includes time range and VSCode usage duration if data exists
- Mentions data gap if no matching activity exists
- Returns within 5 seconds in normal local conditions

## Validation Scenario 2: Daily Report Recipe

**Question**:

```text
生成今天日报
```

**Expected planning**:

- `routeType`: `recipe`
- `complexity`: `recipe`
- `recipeId`: `daily_report`
- Output format is report
- Evidence is enabled by default

**Expected execution**:

- Resolve time range
- Collect activity profile
- Collect timeline
- Collect top windows/statistics
- Collect evidence when available

**Expected answer**:

- Chinese structured report
- Contains main activities, time distribution, key outputs, and evidence/data basis
- Uses local time values directly
- Does not invent unsupported accomplishments

## Validation Scenario 3: Project Progress Recipe

**Question**:

```text
总结这周 activity_collector 的项目进度
```

**Expected planning**:

- `routeType`: `recipe`
- `complexity`: `recipe`
- Intent is project progress
- Target project or keywords include activity_collector
- Time range hint is this week

**Expected answer**:

- Project-focused summary
- Includes time invested, relevant activity segments, likely outputs, and evidence basis
- Marks uncertain conclusions where project matching is weak

## Validation Scenario 4: Complex Custom Plan

**Question**:

```text
复盘最近三天 activity_collector 为什么进展慢，区分开发、调试、查资料和配置环境，还要指出阻塞点。
```

**Expected planning**:

- `routeType`: `custom`
- `complexity`: `custom`
- Custom plan includes multiple purposeful steps
- Steps cover time range, project/topic filtering, activity categorization, focus/context-switch analysis, evidence collection, and synthesis needs
- All planned capabilities pass allowed-capability validation

**Expected execution**:

- Each step records status and output summary
- Optional missing data is captured as warning rather than silently ignored
- Required failures are surfaced clearly

**Expected answer**:

- Chinese detailed review
- Separates development, debugging, research, configuration/environment, and possible distraction/context-switch time when supported by data
- Lists likely blockers with evidence or uncertainty markings
- Includes planning/evidence summary when available

## Validation Scenario 5: Clarification Required

**Question**:

```text
帮我总结一下那个项目最近的情况
```

**Expected planning**:

- If project and time range cannot be reasonably inferred, `needsClarification = true`
- Clarification question is short and specific
- No activity-analysis execution happens before clarification is answered

**Expected answer**:

- Asks user to clarify target project and/or time range
- Does not fabricate a project target

## Validation Scenario 6: Non-activity Chat

**Question**:

```text
你能做什么？
```

**Expected planning/route**:

- System identifies that no activity data analysis is needed
- Uses direct answer route and skips activity-analysis execution

**Expected answer**:

- Chinese capability explanation
- Does not query activity data

## Validation Scenario 7: Evidence Verification

**Question**:

```text
昨天主要完成了哪些工作？
```

**Expected verification**:

- Major claims in final answer have data basis or uncertainty marking
- Unsupported strong claims are revised or removed
- If data coverage is low, final answer explicitly says so

## Regression Checklist

- [ ] All activity-analysis questions produce a Planning Result before execution
- [ ] Quick questions do not trigger full report workflows
- [ ] Standard report questions keep stable sections across repeated runs
- [ ] Complex questions produce validated custom plans
- [ ] Missing critical parameters trigger clarification before execution
- [ ] Final answers are Chinese
- [ ] Local time values are not reinterpreted as another timezone
- [ ] Evidence gaps are explicitly disclosed
- [ ] Unsupported major claims are removed, revised, or marked uncertain
- [ ] Existing chat API still returns a streamable final answer

## Success Criteria Mapping

- SC-001: Use a 30-question fixture set with expected intent/complexity/route labels
- SC-002: Time quick question responses under normal local conditions
- SC-003: Validate required standard-report sections and data basis
- SC-004: Validate custom-plan summary, conclusions, evidence, and uncertainty
- SC-005: Run major-claim evidence checks on final answers
- SC-006: Include clarification-required fixture cases
- SC-007: Repeat same standard report type 10 times and compare section structure
- SC-008: Inspect planning summary readability and correctness within 1 minute
