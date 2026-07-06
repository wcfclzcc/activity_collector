import type { Intent } from "./plan-schema";

export interface RecipeDescriptor {
  id: RecipeId;
  name: string;
  supportedIntents: Intent[];
  requiredParameters: string[];
  outputSections: string[];
}

export interface AnalysisRecipe extends RecipeDescriptor {
  optionalParameters: string[];
  steps: RecipeStep[];
  evidencePolicy: {
    required: boolean;
    includeScreenshotsDefault: boolean;
    minimumEvidenceItems: number;
  };
  failurePolicy: "stop_with_error";
}

export interface RecipeStep {
  id: string;
  capability: string;
  input: Record<string, string>;
  required: boolean;
  reason: string;
}

export type RecipeId =
  | "quick_app_usage"
  | "quick_activity_lookup"
  | "daily_report"
  | "weekly_report"
  | "project_progress"
  | "task_review"
  | "focus_review"
  | "work_session_review";

const resolveRange: RecipeStep = {
  id: "resolve_range",
  capability: "resolve_time_range",
  input: { question: "$question", default_recent_days: "$defaultRecentDays" },
  required: true,
  reason: "确定用户问题对应的本地时间范围",
};

export const ANALYSIS_RECIPES: Record<RecipeId, AnalysisRecipe> = {
  quick_app_usage: {
    id: "quick_app_usage",
    name: "应用使用时长快速问答",
    supportedIntents: ["quick_app_usage"],
    requiredParameters: ["timeRangeHint", "target.app"],
    optionalParameters: ["target.keywords"],
    outputSections: ["简洁结论", "时间范围", "数据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      {
        id: "top_windows",
        capability: "get_top_windows",
        input: { range_id: "$steps.resolve_range.range_id", limit: "30" },
        required: true,
        reason: "统计时间范围内主要窗口和应用使用时长",
      },
    ],
  },
  quick_activity_lookup: {
    id: "quick_activity_lookup",
    name: "活动片段快速查询",
    supportedIntents: ["quick_activity_lookup", "ad_hoc_activity_question"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["target.topic", "target.keywords"],
    outputSections: ["简洁结论", "相关活动", "数据说明"],
    evidencePolicy: { required: false, includeScreenshotsDefault: false, minimumEvidenceItems: 0 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      {
        id: "timeline",
        capability: "get_timeline",
        input: {
          range_id: "$steps.resolve_range.range_id",
          limit: "50",
          min_duration_seconds: "10",
          keywords: "$target.keywords",
        },
        required: true,
        reason: "获取轻量活动时间线用于快速回答",
      },
    ],
  },
  daily_report: {
    id: "daily_report",
    name: "日报",
    supportedIntents: ["daily_report"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["outputStyle.includeEvidence"],
    outputSections: ["主要工作", "时间分布", "关键产出", "证据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [resolveRange, profileStep(), timelineStep(), topWindowsStep(), evidenceStep()],
  },
  weekly_report: {
    id: "weekly_report",
    name: "周报",
    supportedIntents: ["weekly_report"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["outputStyle.includeEvidence"],
    outputSections: ["本周概览", "主要项目", "时间分布", "证据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [resolveRange, profileStep(), timelineStep(120), topWindowsStep(), evidenceStep()],
  },
  project_progress: {
    id: "project_progress",
    name: "项目进度",
    supportedIntents: ["project_progress"],
    requiredParameters: ["timeRangeHint", "target.keywords"],
    optionalParameters: ["target.project", "outputStyle.includeEvidence"],
    outputSections: ["项目进展", "投入时间", "相关活动", "证据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      {
        id: "project_timeline",
        capability: "search_topic",
        input: {
          range_id: "$steps.resolve_range.range_id",
          topic: "$target.keywords",
          limit: "80",
        },
        required: true,
        reason: "筛选目标项目相关活动片段",
      },
      {
        id: "progress",
        capability: "generateProjectProgress",
        input: {
          range_id: "$steps.resolve_range.range_id",
          project: "$target.topic",
          project_keywords: "$target.keywords",
        },
        required: true,
        reason: "汇总项目投入、相关活动和进度线索",
      },
      {
        id: "open_tasks",
        capability: "detectOpenTasks",
        input: { range_id: "$steps.resolve_range.range_id", project: "$target.topic" },
        required: true,
        reason: "识别后续工作、未完成事项和风险线索",
      },
      evidenceStep(),
    ],
  },
  task_review: {
    id: "task_review",
    name: "任务回顾",
    supportedIntents: ["task_review"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["target.project"],
    outputSections: ["可能未完成事项", "来源依据", "不确定性"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      timelineStep(100),
      {
        id: "open_tasks",
        capability: "detectOpenTasks",
        input: { range_id: "$steps.resolve_range.range_id" },
        required: true,
        reason: "识别可能未完成事项",
      },
      evidenceStep(),
    ],
  },
  focus_review: {
    id: "focus_review",
    name: "专注复盘",
    supportedIntents: ["focus_review"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["target.project"],
    outputSections: ["专注时间", "上下文切换", "可能分心", "证据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      {
        id: "focus",
        capability: "analyzeFocusTime",
        input: { range_id: "$steps.resolve_range.range_id", group_by: "app" },
        required: true,
        reason: "分析专注和上下文切换",
      },
      timelineStep(100),
      evidenceStep(),
    ],
  },
  work_session_review: {
    id: "work_session_review",
    name: "工作过程复盘",
    supportedIntents: ["work_session_review"],
    requiredParameters: ["timeRangeHint"],
    optionalParameters: ["target.project", "target.topic"],
    outputSections: ["过程还原", "活动分类", "阻塞点", "证据说明"],
    evidencePolicy: { required: true, includeScreenshotsDefault: true, minimumEvidenceItems: 1 },
    failurePolicy: "stop_with_error",
    steps: [
      resolveRange,
      {
        id: "work_session",
        capability: "reconstructWorkSession",
        input: { range_id: "$steps.resolve_range.range_id", query: "$target.topic" },
        required: true,
        reason: "还原连续工作过程",
      },
      evidenceStep(),
    ],
  },
};

function profileStep(): RecipeStep {
  return {
    id: "profile",
    capability: "get_activity_profile",
    input: { range_id: "$steps.resolve_range.range_id" },
    required: true,
    reason: "获取数据覆盖和数量概览",
  };
}

function timelineStep(limit = 80): RecipeStep {
  return {
    id: "timeline",
    capability: "get_timeline",
    input: {
      range_id: "$steps.resolve_range.range_id",
      limit: String(limit),
      min_duration_seconds: "10",
    },
    required: true,
    reason: "获取活动时间线",
  };
}

function topWindowsStep(): RecipeStep {
  return {
    id: "top_windows",
    capability: "get_top_windows",
    input: { range_id: "$steps.resolve_range.range_id", limit: "20" },
    required: true,
    reason: "统计主要应用和窗口",
  };
}

function evidenceStep(): RecipeStep {
  return {
    id: "evidence",
    capability: "get_evidence",
    input: { range_id: "$steps.resolve_range.range_id", limit: "8" },
    required: false,
    reason: "采样截图或活动证据",
  };
}

export function getRecipe(recipeId: string | undefined): AnalysisRecipe | undefined {
  if (!recipeId) return undefined;
  return ANALYSIS_RECIPES[recipeId as RecipeId];
}

export function getRecipeDescriptors(): RecipeDescriptor[] {
  return Object.values(ANALYSIS_RECIPES).map(
    ({ id, name, supportedIntents, requiredParameters, outputSections }) => ({
      id,
      name,
      supportedIntents,
      requiredParameters,
      outputSections,
    }),
  );
}
