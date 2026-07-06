# AI Planner-first Routes

Planner-first 架构把活动分析请求分为三类：

- `quick`: 简单应用/活动查询，例如“今天用了多久 VSCode？”
- `recipe`: 标准报告，例如日报、周报、项目进度、任务回顾、专注复盘
- `custom`: 多目标复杂复盘，例如区分开发、调试、查资料并指出阻塞点

所有涉及活动数据分析的问题都先进入 `planner.ts`，再由 `executor.ts` 执行校验后的能力步骤，由 `synthesizer.ts` 生成中文回答，由 `verifier.ts` 检查主要结论证据覆盖。
