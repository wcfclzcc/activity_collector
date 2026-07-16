# Quickstart: Activity 可视化报表 v1

## Prerequisites

- 已配置 `apps/web/.env.local`
- `DATABASE_PATH` 指向存在的 `activity.sqlite`
- `CAPTURE_ROOT` 指向存在的 captures 目录
- 已运行 Web 迁移

## Setup

```bash
cd apps/web
npm run db:migrate
npm run dev
```

访问：

- http://localhost:3002/reports
- http://localhost:3002/projects

## Generate Daily Memory

页面如果提示缺失日报，可以点击“生成缺失日报”。也可以直接调用：

```bash
curl -X POST http://localhost:3002/api/reports/build-daily \
  -H "content-type: application/json" \
  -d "{\"dates\":[\"2026-07-09\"],\"force\":false}"
```

生成失败时响应会包含真实错误；不会返回假成功。

## Validate Reports

```bash
curl "http://localhost:3002/api/reports/period?kind=daily&anchorDate=2026-07-09"
curl "http://localhost:3002/api/reports/period?kind=weekly&anchorDate=2026-07-09"
curl "http://localhost:3002/api/reports/period?kind=monthly&anchorDate=2026-07-09"
curl "http://localhost:3002/api/projects"
```

## Test

```bash
cd apps/web
npm run test
npm run check
npm run build
```
