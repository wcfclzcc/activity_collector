import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";

export const getEvidenceSchema: ToolDefinition = {
  name: "get_evidence",
  description: "为已检索到的时间线片段抽样截图路径和 UIA 可见文本证据。",
  parameters: {
    type: "object",
    properties: {
      timeline_id: { type: "string" },
      max_items: { type: "integer", default: 12 },
    },
    required: ["timeline_id"],
  },
};

export function getEvidence(
  context: ToolContext,
  args: Record<string, unknown>
): Record<string, unknown> {
  const timelineId = String(args.timeline_id || "");
  const maxItems = Math.min(Math.max(Number(args.max_items) || 12, 1), 30);

  const timeline = context.timelines.get(timelineId);
  if (!timeline) {
    return { error: `unknown timeline_id: ${timelineId}` };
  }

  const repository = new ActivityRepository(context.db);
  const evidence = repository.sampleEvidenceForSegments(timeline, 1, maxItems);

  return {
    timeline_id: timelineId,
    evidence: evidence.map((e) => ({
      type: e.type,
      timestamp: e.timestamp.toISOString(),
      title: e.title,
      content_preview: e.contentPreview,
      source_id: e.sourceId,
    })),
  };
}
