# Implementation Plan: Activity 可视化报表 v1

**Date**: 2026-07-09
**Spec**: [spec.md](spec.md)

## Summary

新增两个以 memory 表为事实源的可视化页面：`/reports` 用日期周期查看日报、最近 7 天、最近 30 天；`/projects` 用项目和任务查看最新进展。页面只展示已生成的记忆数据，缺失日报时显式报错并提供生成动作。

## Technical Context

- **App**: `apps/web` Next.js App Router
- **Storage**: SQLite `activity.sqlite`
- **Source tables**: `daily_summaries`、`project_updates`、`task_updates`、`project_memory`、`task_memory`、`memory_evidence_refs`
- **Generation**: `MemoryEngine.buildDailyMemory`
- **UI**: 复用现有 Tailwind、lucide-react、基础 Button/Badge；不新增图表库
- **Error rule**: 不做 fallback；缺数据、缺参数、坏 JSON、生成失败都返回真实错误

## Implementation

- 新增 `types/reports.ts` 定义报表、项目、任务和证据视图类型。
- 新增 `lib/reports/service.ts`：
  - 计算 `daily`、最近 7 天、最近 30 天日期列表。
  - 查询 memory 表并聚合日报、项目更新、任务更新。
  - 周期内缺少任意日报时抛出 `MissingDailyMemoryError`。
- 新增 API：
  - `GET /api/reports/period`
  - `POST /api/reports/build-daily`
  - `GET /api/projects`
  - `GET /api/projects/{projectId}`
- 新增共享导航组件，连接报表、项目、对话、历史、设置。
- 新增 `/reports` 和 `/projects` 页面。
- 修正 memory tools 中缺参返回 `{ error }` 的路径，改为直接抛错。

## Validation

- 单元测试覆盖周期日期计算、缺日报、项目/任务证据聚合。
- API 测试覆盖成功、缺失、非法参数。
- 最终运行：
  - `cd apps/web && npm run test`
  - `cd apps/web && npm run check`
  - `cd apps/web && npm run build`
