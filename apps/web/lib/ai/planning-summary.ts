import type { ExecutablePlan, PlanningResult, VerificationResult } from "./plan-schema";

export function formatPlanningSummary(plan: PlanningResult, executable?: ExecutablePlan): string {
  const lines = [
    "### 分析计划",
    `- 意图：${plan.intent}`,
    `- 复杂度：${plan.complexity}`,
    `- 路线：${plan.routeType}${plan.recipeId ? ` / ${plan.recipeId}` : ""}`,
  ];

  if (plan.timeRangeHint) lines.push(`- 时间范围提示：${plan.timeRangeHint}`);
  if (plan.target?.project) lines.push(`- 目标项目：${plan.target.project}`);
  if (plan.target?.app) lines.push(`- 目标应用：${plan.target.app}`);
  if (plan.target?.keywords?.length) lines.push(`- 关键词：${plan.target.keywords.join("、")}`);
  if (plan.assumptions.length) lines.push(`- 假设：${plan.assumptions.join("；")}`);
  if (executable) lines.push(`- 步骤数：${executable.steps.length}`);

  return lines.join("\n");
}

export function formatVerificationSummary(verification: VerificationResult): string {
  const supported = verification.claimChecks.filter((check) => check.status === "supported").length;
  const uncertain = verification.claimChecks.filter(
    (check) => check.status === "uncertain_ok",
  ).length;
  const unsupported = verification.claimChecks.filter(
    (check) => check.status === "unsupported",
  ).length;
  return [
    "### 证据检查",
    `- 状态：${verification.status}`,
    `- 有证据支撑：${supported}`,
    `- 已标注不确定：${uncertain}`,
    `- 缺少支撑：${unsupported}`,
  ].join("\n");
}
