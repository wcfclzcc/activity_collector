# API Contracts: Activity 可视化报表 v1

## GET /api/reports/period

查询日报、最近 7 天或最近 30 天报表。

### Query

- `kind`: `daily | weekly | monthly`
- `anchorDate`: `YYYY-MM-DD`

### Success

```json
{
  "kind": "weekly",
  "anchorDate": "2026-07-09",
  "startDate": "2026-07-03",
  "endDate": "2026-07-09",
  "dates": ["2026-07-03", "2026-07-04"],
  "stats": {
    "totalRawEvents": 1234,
    "totalInteractionEvents": 88,
    "totalFrames": 36,
    "days": 7,
    "projects": 2,
    "tasks": 5,
    "blockedTasks": 1,
    "completedTasks": 2
  },
  "dailyReports": [],
  "projects": [],
  "tasks": []
}
```

### Missing Daily Memory

```json
{
  "error": "MISSING_DAILY_MEMORY",
  "message": "missing daily memory for dates: 2026-07-08, 2026-07-09",
  "missingDates": ["2026-07-08", "2026-07-09"]
}
```

Status: `409`

## POST /api/reports/build-daily

生成缺失日报。

### Body

```json
{
  "dates": ["2026-07-09"],
  "force": false
}
```

### Success

```json
{
  "results": [
    {
      "date": "2026-07-09",
      "status": "built",
      "dailySummaryId": "daily_2026-07-09"
    }
  ]
}
```

如果 `force=false` 且日报已存在，返回 `status=skipped`。

## GET /api/projects

返回已生成的项目记忆列表。

```json
{
  "projects": [
    {
      "id": "project_x",
      "name": "activity_collector",
      "aliases": ["Activity Intelligence"],
      "memory": {
        "summary": "持续推进活动智能分析。",
        "status": "in_progress",
        "lastUpdateDate": "2026-07-09"
      },
      "taskCount": 3,
      "blockedTaskCount": 1,
      "latestUpdateDate": "2026-07-09"
    }
  ]
}
```

## GET /api/projects/{projectId}

返回单个项目详情。

### Query

- `startDate`: optional `YYYY-MM-DD`
- `endDate`: optional `YYYY-MM-DD`

### Success

```json
{
  "project": {},
  "updates": [],
  "tasks": [],
  "evidenceRefs": []
}
```

### Errors

- `404 NOT_FOUND`: 项目不存在。
- `400 INVALID_DATE_RANGE`: 日期格式非法。
- `500 PROJECT_DETAIL_FAILED`: 数据库或解析失败。
