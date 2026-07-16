import { ActivityRepository } from "@/lib/repository";
import { formatLocalTime } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const generateBlogDraftSchema: ToolDefinition = {
  name: "generateBlogDraft",
  description: "基于工作过程生成技术博客草稿。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      topic: { type: "string" },
      style: {
        type: "string",
        enum: ["technical", "tutorial", "debugging_note", "experience_summary"],
        default: "technical",
      },
    },
    required: ["range_id"],
  },
};

export function generateBlogDraft(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const topic = String(args.topic || args.query || "");

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const keywords = topic ? topic.split(/\s+/).filter(Boolean) : [];
  const repository = new ActivityRepository(context.db);
  const segments = repository.buildTimeline(range, {
    minDurationSeconds: 5,
    topicKeywords: keywords,
    limit: 5000,
  });

  if (segments.length === 0) {
    return { range_id: rangeId, error: "没有找到可重建的工作会话" };
  }

  const timeline = segments.map(
    (s) => `- ${formatLocalTime(s.start)} ${s.processName}: ${s.windowTitle.substring(0, 60)}`,
  );

  return {
    range_id: rangeId,
    draft: {
      title: topic || "技术博客草稿",
      outline: ["背景", "问题描述", "排查过程", "解决方案", "总结"],
      draft: `# ${topic || "技术博客草稿"}\n\n## 背景\n\n基于 ${range.label} 的工作记录生成。\n\n## 时间线\n\n${timeline.join("\n")}\n\n## 总结\n\n待补充。`,
      evidence_ids: [],
    },
  };
}
