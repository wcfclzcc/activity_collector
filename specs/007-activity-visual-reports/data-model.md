# Data Model: Activity 可视化报表 v1

## Storage Decision

本版本不新增表。所有报表视图都是只读查询或显式日报生成动作，数据来源为现有 memory 表。

## Existing Tables Used

- `daily_summaries`: 每日摘要、活动起止时间、事件数量、模型信息。
- `project_updates`: 每日项目进展、实现点、阻塞点、置信度。
- `task_updates`: 每日任务状态和任务摘要。
- `projects`: 项目主数据和分类状态。
- `tasks`: 任务主数据和当前任务状态。
- `project_memory`: 项目长期记忆。
- `task_memory`: 任务长期记忆。
- `entity_aliases`: 项目别名。
- `memory_evidence_refs`: memory 结论关联的证据引用。
- `memory_runs`: 日报生成运行记录。

## View Types

### ReportPeriodSummary

- `kind`: `daily | weekly | monthly`
- `anchorDate`: 锚点日期
- `startDate` / `endDate`: 周期边界
- `dates`: 周期内所有日期
- `stats`: 原始事件、交互事件、截图、项目、任务、阻塞任务、完成任务
- `dailyReports`: 每日摘要列表
- `projects`: 项目进展聚合
- `tasks`: 任务状态聚合

### DailyReportItem

- `date`
- `summary`
- `activityStart`
- `activityEnd`
- `rawEvents`
- `interactionEvents`
- `frames`
- `model`
- `evidenceRefs`

### ProjectProgressSummary

- `id`
- `name`
- `aliases`
- `memory`
- `updateCount`
- `latestUpdateDate`
- `updates`

### TaskProgressSummary

- `id`
- `projectId`
- `title`
- `status`
- `memory`
- `updateCount`
- `latestUpdateDate`
- `updates`

### EvidenceRefView

- `memoryType`
- `memoryId`
- `sourceTable`
- `sourceId`
- `timestamp`
- `title`
- `contentPreview`
- `metadata`

## Error Model

- 缺失日报：`MISSING_DAILY_MEMORY`，附带 `missingDates`。
- 不合法日期：`INVALID_*_DATE`。
- 不合法周期：`INVALID_REPORT_KIND`。
- 项目不存在：`NOT_FOUND`。
- 数据库 JSON 字段无法解析为期望结构时直接抛错。
