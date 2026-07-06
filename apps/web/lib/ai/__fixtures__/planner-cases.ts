import type { Complexity, Intent, RouteType } from "../plan-schema";

export interface PlannerTestCase {
  id: string;
  question: string;
  expectedIntent: Intent;
  expectedComplexity: Complexity;
  expectedRouteType: RouteType;
  expectedRecipeId?: string;
  requiredParameters?: string[];
  mustClarify?: boolean;
}

export const QUICK_CASES: PlannerTestCase[] = [
  {
    id: "quick-001",
    question: "今天用了多久 VSCode？",
    expectedIntent: "quick_app_usage",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
  },
  {
    id: "quick-002",
    question: "昨天 Chrome 用了多久？",
    expectedIntent: "quick_app_usage",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
  },
  {
    id: "quick-003",
    question: "今天主要用了哪些应用？",
    expectedIntent: "quick_activity_lookup",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
  },
  {
    id: "quick-004",
    question: "最近几天有没有打开 Cursor？",
    expectedIntent: "quick_activity_lookup",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
  },
  {
    id: "quick-005",
    question: "今天 Terminal 活动多吗？",
    expectedIntent: "quick_activity_lookup",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
  },
  {
    id: "quick-006",
    question: "昨天 Edge 看了多久？",
    expectedIntent: "quick_app_usage",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
  },
  {
    id: "quick-007",
    question: "今天 Code 使用时长",
    expectedIntent: "quick_app_usage",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
  },
  {
    id: "quick-008",
    question: "本周用 PowerShell 多久？",
    expectedIntent: "quick_app_usage",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_app_usage",
  },
  {
    id: "quick-009",
    question: "今天工作活动概览",
    expectedIntent: "quick_activity_lookup",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
  },
  {
    id: "quick-010",
    question: "昨天有哪些活动？",
    expectedIntent: "quick_activity_lookup",
    expectedComplexity: "quick",
    expectedRouteType: "quick",
    expectedRecipeId: "quick_activity_lookup",
  },
];

export const RECIPE_CASES: PlannerTestCase[] = [
  {
    id: "recipe-001",
    question: "生成今天日报",
    expectedIntent: "daily_report",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "daily_report",
  },
  {
    id: "recipe-002",
    question: "生成本周周报",
    expectedIntent: "weekly_report",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "weekly_report",
  },
  {
    id: "recipe-003",
    question: "总结这周 activity_collector 的项目进度",
    expectedIntent: "project_progress",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "project_progress",
  },
  {
    id: "recipe-004",
    question: "今天有什么未完成任务？",
    expectedIntent: "task_review",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "task_review",
  },
  {
    id: "recipe-005",
    question: "复盘今天专注时间",
    expectedIntent: "focus_review",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "focus_review",
  },
  {
    id: "recipe-006",
    question: "生成昨天日报",
    expectedIntent: "daily_report",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "daily_report",
  },
  {
    id: "recipe-007",
    question: "上周项目进度报告",
    expectedIntent: "project_progress",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "project_progress",
  },
  {
    id: "recipe-008",
    question: "最近几天待办回顾",
    expectedIntent: "task_review",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "task_review",
  },
  {
    id: "recipe-009",
    question: "本周效率和分心情况",
    expectedIntent: "focus_review",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "focus_review",
  },
  {
    id: "recipe-010",
    question: "activity_collector 最近一周做了什么进展？",
    expectedIntent: "project_progress",
    expectedComplexity: "recipe",
    expectedRouteType: "recipe",
    expectedRecipeId: "project_progress",
  },
];

export const CUSTOM_CASES: PlannerTestCase[] = [
  {
    id: "custom-001",
    question:
      "复盘最近三天 activity_collector 为什么进展慢，区分开发、调试、查资料和配置环境，还要指出阻塞点。",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-002",
    question: "帮我分析昨天为什么效率低，区分分心、查资料和真正编码",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-003",
    question: "还原最近几天 bug 调试过程并指出卡点",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-004",
    question: "复盘这周哪些时间在配置环境，哪些时间在开发",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-005",
    question: "为什么今天 activity_collector 进度慢，列出证据和阻塞点",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-006",
    question: "分析最近三天工作节奏，区分会议、编码、调试和摸鱼",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-007",
    question: "复盘昨天从查资料到实现的完整过程",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-008",
    question: "找出本周项目推进慢的原因并按证据排序",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-009",
    question: "分析今天调试时间为什么这么长",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
  {
    id: "custom-010",
    question: "复盘最近三天主要阻塞和下一步建议",
    expectedIntent: "work_session_review",
    expectedComplexity: "custom",
    expectedRouteType: "custom",
  },
];

export const DIRECT_CASES: PlannerTestCase[] = [
  {
    id: "direct-001",
    question: "你能做什么？",
    expectedIntent: "non_activity_chat",
    expectedComplexity: "none",
    expectedRouteType: "direct_answer",
  },
  {
    id: "direct-002",
    question: "你好",
    expectedIntent: "non_activity_chat",
    expectedComplexity: "none",
    expectedRouteType: "direct_answer",
  },
  {
    id: "direct-003",
    question: "hi",
    expectedIntent: "non_activity_chat",
    expectedComplexity: "none",
    expectedRouteType: "direct_answer",
  },
];
