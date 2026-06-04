import { streamText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { getModel } from "./models";
import { SYSTEM_PROMPT, USER_PROMPT_TEMPLATE } from "./prompts";
import type { ToolContext } from "@/types/tools";
import { ActivityRepository, initDatabase } from "@/lib/repository";
import { parseTimeRange } from "@/lib/time-parser";
import { updateConversation, createMessage } from "@/lib/db/queries";
import { nanoid } from "nanoid";

export interface AgentResult {
  response: Response;
  conversationId: string;
}

// 工具定义
function createToolDefinitions(context: ToolContext) {
  return {
    resolve_time_range: tool({
      description: "解析用户问题中的时间范围，例如今天、昨天、5-18、最近几天。必须先调用。",
      inputSchema: z.object({
        question: z.string().describe("用户原始问题"),
        default_recent_days: z.number().optional().default(7).describe("未明确日期时默认最近几天"),
      }),
      execute: async (input) => {
        console.log("[Tool] resolve_time_range:", input);
        const parsed = parseTimeRange(input.question, context.now, input.default_recent_days);
        const repository = new ActivityRepository(context.db);
        const profile = repository.profile(parsed.timeRange);
        const rangeId = `range_${context.ranges.size + 1}`;
        context.ranges.set(rangeId, parsed.timeRange);
        context.profiles.set(rangeId, profile);
        return {
          range_id: rangeId,
          explicit: parsed.explicit,
          requested_range: {
            start: parsed.timeRange.start.toISOString(),
            end: parsed.timeRange.end.toISOString(),
            label: parsed.timeRange.label,
          },
          profile: {
            date_label: profile.dateLabel,
            raw_events: profile.rawEvents,
            interaction_events: profile.interactionEvents,
            frames: profile.frames,
          },
        };
      },
    }),

    get_activity_profile: tool({
      description: "获取时间范围内的数据覆盖和数量概览。",
      inputSchema: z.object({
        range_id: z.string().describe("resolve_time_range 返回的 range_id"),
      }),
      execute: async (input) => {
        console.log("[Tool] get_activity_profile:", input);
        const profile = context.profiles.get(input.range_id);
        if (!profile) return { error: `unknown range_id: ${input.range_id}` };
        return {
          range_id: input.range_id,
          profile: {
            date_label: profile.dateLabel,
            start: profile.start?.toISOString() || null,
            end: profile.end?.toISOString() || null,
            raw_events: profile.rawEvents,
            interaction_events: profile.interactionEvents,
            frames: profile.frames,
          },
        };
      },
    }),

    get_timeline: tool({
      description: "合并窗口事件为活动时间线，可按关键词过滤。",
      inputSchema: z.object({
        range_id: z.string(),
        limit: z.number().optional().default(80),
        min_duration_seconds: z.number().optional().default(10),
        keywords: z.array(z.string()).optional().default([]),
      }),
      execute: async (input) => {
        console.log("[Tool] get_timeline:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const timeline = repository.buildTimeline(range, {
          minDurationSeconds: input.min_duration_seconds,
          topicKeywords: input.keywords,
          limit: input.limit,
        });
        const timelineId = `timeline_${context.timelines.size + 1}`;
        context.timelines.set(timelineId, timeline);
        return {
          range_id: input.range_id,
          timeline_id: timelineId,
          segments: timeline.map((seg) => ({
            start: seg.start.toISOString(),
            end: seg.end.toISOString(),
            duration_seconds: seg.durationSeconds,
            process_name: seg.processName,
            window_title: seg.windowTitle,
            activity_type: seg.activityType,
            topic_hints: seg.topicHints,
            event_count: seg.eventCount,
          })),
        };
      },
    }),

    get_top_windows: tool({
      description: "获取时间范围内最活跃的窗口应用。",
      inputSchema: z.object({
        range_id: z.string(),
        limit: z.number().optional().default(20),
      }),
      execute: async (input) => {
        console.log("[Tool] get_top_windows:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const windows = repository.aggregateWindows(range, input.limit);
        return { range_id: input.range_id, windows };
      },
    }),

    search_topic: tool({
      description: "在活动时间线中搜索某个主题/事件的相关片段。",
      inputSchema: z.object({
        range_id: z.string(),
        topic: z.string(),
        limit: z.number().optional().default(80),
      }),
      execute: async (input) => {
        console.log("[Tool] search_topic:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const keywords = input.topic.split(/\s+/).filter((k) => k.trim());
        const repository = new ActivityRepository(context.db);
        const timeline = repository.buildTimeline(range, {
          minDurationSeconds: 5,
          topicKeywords: keywords,
          limit: input.limit,
        });
        const timelineId = `timeline_${context.timelines.size + 1}`;
        context.timelines.set(timelineId, timeline);
        return {
          range_id: input.range_id,
          timeline_id: timelineId,
          topic: input.topic,
          keywords,
          segments: timeline.map((seg) => ({
            start: seg.start.toISOString(),
            end: seg.end.toISOString(),
            duration_seconds: seg.durationSeconds,
            process_name: seg.processName,
            window_title: seg.windowTitle,
            activity_type: seg.activityType,
            topic_hints: seg.topicHints,
            event_count: seg.eventCount,
          })),
        };
      },
    }),

    get_evidence: tool({
      description: "获取时间范围内的截图证据。",
      inputSchema: z.object({
        range_id: z.string(),
        limit: z.number().optional().default(12),
      }),
      execute: async (input) => {
        console.log("[Tool] get_evidence:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 100 });
        const evidence = repository.sampleEvidenceForSegments(segments, 1, input.limit);
        const evidenceWithPaths = evidence.map((e) => ({
          ...e,
          thumbnail_url: e.contentPreview ? `/api/screenshots/${e.contentPreview}` : null,
          timestamp: e.timestamp.toISOString(),
        }));
        return { range_id: input.range_id, evidence: evidenceWithPaths };
      },
    }),

    getBrowserContext: tool({
      description: "获取浏览器访问上下文，从窗口标题提取 URL 和页面标题。",
      inputSchema: z.object({
        range_id: z.string(),
        query: z.string().optional().default(""),
        limit: z.number().optional().default(50),
      }),
      execute: async (input) => {
        console.log("[Tool] getBrowserContext:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const windows = repository.aggregateWindows(range, 200);
        const browserWindows = windows.filter((w) => {
          const lower = `${w.processName} ${w.windowTitle}`.toLowerCase();
          return lower.includes("chrome") || lower.includes("edge") || lower.includes("firefox");
        });
        return {
          range_id: input.range_id,
          browser_windows: browserWindows.slice(0, input.limit),
        };
      },
    }),

    getDevContext: tool({
      description: "获取开发上下文（文件路径、仓库信息），筛选开发工具进程。",
      inputSchema: z.object({
        range_id: z.string(),
        query: z.string().optional().default(""),
        apps: z.array(z.string()).optional().default([]),
        limit: z.number().optional().default(50),
      }),
      execute: async (input) => {
        console.log("[Tool] getDevContext:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const windows = repository.aggregateWindows(range, 200);
        const devWindows = windows.filter((w) => {
          const lower = `${w.processName} ${w.windowTitle}`.toLowerCase();
          return lower.includes("code") || lower.includes("cursor") || lower.includes("terminal") || lower.includes("pycharm");
        });
        return {
          range_id: input.range_id,
          dev_windows: devWindows.slice(0, input.limit),
        };
      },
    }),

    ocrScreenshots: tool({
      description: "对指定截图做 OCR 提取文字，结果自动缓存。",
      inputSchema: z.object({
        screenshot_ids: z.array(z.string()),
        max_count: z.number().optional().default(30),
        force_refresh: z.boolean().optional().default(false),
      }),
      execute: async (input) => {
        console.log("[Tool] ocrScreenshots:", input);
        // OCR 功能需要实际实现，这里返回占位
        return {
          screenshot_ids: input.screenshot_ids,
          message: "OCR 功能需要配置 OCR 服务才能使用",
        };
      },
    }),

    deduplicateScreenshots: tool({
      description: "基于 pHash 对截图去重，减少重复画面。",
      inputSchema: z.object({
        range_id: z.string(),
        similarity_threshold: z.number().optional().default(6),
      }),
      execute: async (input) => {
        console.log("[Tool] deduplicateScreenshots:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const frames = repository.getFrames(range, 5000);
        return {
          range_id: input.range_id,
          total_frames: frames.length,
          message: "截图去重功能需要 pHash 计算支持",
        };
      },
    }),

    clusterTimeline: tool({
      description: "按上下文把时间线聚合成活动片段，支持不同目的的切片策略。",
      inputSchema: z.object({
        range_id: z.string(),
        purpose: z.enum(["daily_report", "project_progress", "blog_material", "task_detection", "time_review"]),
        query: z.string().optional().default(""),
        min_segment_minutes: z.number().optional(),
        max_segment_minutes: z.number().optional(),
      }),
      execute: async (input) => {
        console.log("[Tool] clusterTimeline:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        return {
          range_id: input.range_id,
          purpose: input.purpose,
          total_segments: segments.length,
          segments: segments.slice(0, 30).map((s) => ({
            start: s.start.toISOString(),
            end: s.end.toISOString(),
            duration_seconds: s.durationSeconds,
            process_name: s.processName,
            window_title: s.windowTitle,
            activity_type: s.activityType,
          })),
        };
      },
    }),

    extractTextContext: tool({
      description: "从多种来源提取文本上下文。",
      inputSchema: z.object({
        range_id: z.string(),
        sources: z.array(z.string()),
        query: z.string().optional().default(""),
        limit: z.number().optional().default(100),
      }),
      execute: async (input) => {
        console.log("[Tool] extractTextContext:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const windows = repository.aggregateWindows(range, input.limit);
        return {
          range_id: input.range_id,
          sources: input.sources,
          windows: windows.map((w) => ({
            process_name: w.processName,
            window_title: w.windowTitle,
            duration_seconds: w.durationSeconds,
          })),
        };
      },
    }),

    identifyProject: tool({
      description: "判断活动属于哪个项目，按优先级匹配：用户别名 > 文件路径 > 窗口标题/URL > 应用名。",
      inputSchema: z.object({
        segment_ids: z.array(z.string()).optional(),
        range_id: z.string().optional(),
        hints: z.array(z.string()).optional().default([]),
      }),
      execute: async (input) => {
        console.log("[Tool] identifyProject:", input);
        if (!input.range_id) return { error: "range_id is required" };
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 100 });
        return {
          range_id: input.range_id,
          hints: input.hints,
          segments: segments.map((s) => ({
            process_name: s.processName,
            window_title: s.windowTitle,
            activity_type: s.activityType,
            topic_hints: s.topicHints,
          })),
        };
      },
    }),

    detectOpenTasks: tool({
      description: "从窗口标题和键盘文本中检测待办事项，识别'明天处理''TODO'等表达。",
      inputSchema: z.object({
        range_id: z.string(),
        project: z.string().optional(),
        sources: z.array(z.string()).optional(),
      }),
      execute: async (input) => {
        console.log("[Tool] detectOpenTasks:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        const taskPatterns = [/TODO[：:]\s*(.+)/i, /FIXME[：:]\s*(.+)/i, /待(办|确认|处理|完成)[：:]\s*(.+)/i];
        const tasks: Array<{ text: string; source: string }> = [];
        for (const seg of segments) {
          for (const pattern of taskPatterns) {
            const match = seg.windowTitle.match(pattern);
            if (match) {
              tasks.push({ text: match[0], source: seg.windowTitle });
            }
          }
        }
        return {
          range_id: input.range_id,
          tasks,
          total_segments_scanned: segments.length,
        };
      },
    }),

    analyzeFocusTime: tool({
      description: "分析专注时间块、上下文切换次数和可能的分心时段。",
      inputSchema: z.object({
        range_id: z.string(),
        group_by: z.enum(["app", "project", "domain", "activity_type"]).optional().default("app"),
      }),
      execute: async (input) => {
        console.log("[Tool] analyzeFocusTime:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        const totalMinutes = Math.round(segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60);
        return {
          range_id: input.range_id,
          group_by: input.group_by,
          total_minutes: totalMinutes,
          total_segments: segments.length,
          segments: segments.slice(0, 20).map((s) => ({
            start: s.start.toISOString(),
            end: s.end.toISOString(),
            duration_seconds: s.durationSeconds,
            process_name: s.processName,
            activity_type: s.activityType,
          })),
        };
      },
    }),

    reconstructWorkSession: tool({
      description: "还原一段连续工作过程，适合生成技术博客或排查记录。",
      inputSchema: z.object({
        range_id: z.string(),
        query: z.string().optional().default(""),
        include_browser: z.boolean().optional().default(true),
        include_code: z.boolean().optional().default(true),
      }),
      execute: async (input) => {
        console.log("[Tool] reconstructWorkSession:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        return {
          range_id: input.range_id,
          query: input.query,
          segments: segments.slice(0, 30).map((s) => ({
            start: s.start.toISOString(),
            end: s.end.toISOString(),
            duration_seconds: s.durationSeconds,
            process_name: s.processName,
            window_title: s.windowTitle,
            activity_type: s.activityType,
          })),
        };
      },
    }),

    generateDailyReport: tool({
      description: "生成包含主要工作、时间分布、关键产出、未完成事项的日报。",
      inputSchema: z.object({
        range_id: z.string(),
        style: z.enum(["brief", "detailed", "work_report", "personal_review"]).optional().default("detailed"),
        include_evidence: z.boolean().optional().default(true),
        include_open_tasks: z.boolean().optional().default(true),
        include_time_stats: z.boolean().optional().default(true),
      }),
      execute: async (input) => {
        console.log("[Tool] generateDailyReport:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        const profile = repository.profile(range);
        const appStats = new Map<string, number>();
        for (const seg of segments) {
          appStats.set(seg.processName, (appStats.get(seg.processName) || 0) + seg.durationSeconds);
        }
        const topApps = Array.from(appStats.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([app, seconds]) => ({ app, minutes: Math.round(seconds / 60) }));
        const mainActivities = segments
          .filter((s) => s.durationSeconds > 60)
          .slice(0, 10)
          .map((s) => ({
            time: `${s.start.toISOString().substring(11, 16)} - ${s.end.toISOString().substring(11, 16)}`,
            activity: s.windowTitle.substring(0, 80),
            app: s.processName,
            duration_minutes: Math.round(s.durationSeconds / 60),
          }));
        return {
          range_id: input.range_id,
          report: {
            date: range.label,
            summary: `共 ${profile.rawEvents} 条事件，${segments.length} 个活动片段`,
            main_activities: mainActivities,
            time_stats: { total_minutes: Math.round(segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60), top_apps: topApps },
          },
        };
      },
    }),

    generateProjectProgress: tool({
      description: "生成项目进度报告。",
      inputSchema: z.object({
        range_id: z.string(),
        project_keywords: z.array(z.string()).describe("项目相关关键词"),
      }),
      execute: async (input) => {
        console.log("[Tool] generateProjectProgress:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { topicKeywords: input.project_keywords, limit: 5000 });
        return {
          range_id: input.range_id,
          project_keywords: input.project_keywords,
          matching_segments: segments.length,
          total_minutes: Math.round(segments.reduce((sum, s) => sum + s.durationSeconds, 0) / 60),
          segments: segments.slice(0, 20).map((s) => ({
            time: `${s.start.toISOString().substring(11, 16)} - ${s.end.toISOString().substring(11, 16)}`,
            activity: s.windowTitle.substring(0, 80),
            duration_minutes: Math.round(s.durationSeconds / 60),
          })),
        };
      },
    }),

    generateBlogDraft: tool({
      description: "基于工作过程生成技术博客草稿。",
      inputSchema: z.object({
        range_id: z.string(),
        topic: z.string().optional().default(""),
        style: z.enum(["technical", "tutorial", "debugging_note", "experience_summary"]).optional().default("technical"),
      }),
      execute: async (input) => {
        console.log("[Tool] generateBlogDraft:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        return {
          range_id: input.range_id,
          topic: input.topic,
          style: input.style,
          segments: segments.slice(0, 20).map((s) => ({
            time: `${s.start.toISOString().substring(11, 16)} - ${s.end.toISOString().substring(11, 16)}`,
            activity: s.windowTitle.substring(0, 80),
            app: s.processName,
            duration_minutes: Math.round(s.durationSeconds / 60),
          })),
        };
      },
    }),

    generateTaskReview: tool({
      description: "生成任务回顾报告，识别未完成的任务。",
      inputSchema: z.object({
        range_id: z.string(),
      }),
      execute: async (input) => {
        console.log("[Tool] generateTaskReview:", input);
        const range = context.ranges.get(input.range_id);
        if (!range) return { error: `unknown range_id: ${input.range_id}` };
        const repository = new ActivityRepository(context.db);
        const segments = repository.buildTimeline(range, { limit: 5000 });
        return {
          range_id: input.range_id,
          total_segments: segments.length,
          segments: segments.slice(0, 30).map((s) => ({
            time: `${s.start.toISOString().substring(11, 16)} - ${s.end.toISOString().substring(11, 16)}`,
            activity: s.windowTitle.substring(0, 80),
            app: s.processName,
            activity_type: s.activityType,
            duration_minutes: Math.round(s.durationSeconds / 60),
          })),
        };
      },
    }),
  };
}

export async function runAgent(
  question: string,
  conversationId: string
): Promise<AgentResult> {
  const dbPath = process.env.SQLITE_PATH || "../data/activity.sqlite";
  const captureRoot = process.env.CAPTURE_ROOT || "../captures";

  const db = await initDatabase(dbPath);

  const context: ToolContext = {
    db,
    captureRoot,
    now: new Date(),
    ranges: new Map(),
    profiles: new Map(),
    timelines: new Map(),
  };

  // 预解析时间范围
  const parsed = parseTimeRange(question, context.now, 7);
  const repository = new ActivityRepository(db);

  let preContext: string;
  try {
    const profile = repository.profile(parsed.timeRange);
    preContext = JSON.stringify({
      pre_resolved_range: {
        explicit: parsed.explicit,
        range: {
          start: parsed.timeRange.start.toISOString(),
          end: parsed.timeRange.end.toISOString(),
          label: parsed.timeRange.label,
        },
        profile: {
          date_label: profile.dateLabel,
          raw_events: profile.rawEvents,
          interaction_events: profile.interactionEvents,
          frames: profile.frames,
        },
      },
    });
  } catch (e) {
    preContext = JSON.stringify({ pre_resolved_range: { error: String(e) } });
  }

  // 准备消息
  const userContent = USER_PROMPT_TEMPLATE.replace("{question}", question).replace(
    "{pre_context}",
    preContext
  );

  console.log("[Agent] 开始调用模型...");
  console.log("[Agent] 问题:", question);

  const model = getModel();
  const tools = createToolDefinitions(context);

  // 使用 streamText 并在 onFinish 中保存回复
  const result = streamText({
    model,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
    stopWhen: stepCountIs(5),
    tools,
    onStepFinish: (event) => {
      console.log("[Agent] 步骤完成:", {
        stepType: event.stepType,
        toolCalls: event.toolCalls?.length || 0,
        toolResults: event.toolResults?.length || 0,
      });
    },
    onFinish: async ({ text }) => {
      // 流结束后保存 AI 回复到数据库
      console.log("[Agent] 流结束，保存回复，长度:", text?.length);
      if (text) {
        try {
          await createMessage(nanoid(), conversationId, "assistant", "answer", text);
          await updateConversation(conversationId, { status: "completed", answer: text });
          console.log("[Agent] 回复已保存");
        } catch (e) {
          console.error("[Agent] 保存回复失败:", e);
        }
      }
    },
  });

  // 使用 toUIMessageStreamResponse 返回（和 chatbot 一致）
  const response = result.toUIMessageStreamResponse();

  return {
    response,
    conversationId,
  };
}
