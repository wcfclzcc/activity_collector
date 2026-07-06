import { ActivityRepository } from "@/lib/repository";
import { formatLocalDateTime, LOCAL_TIME_ZONE } from "@/lib/time-format";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { ocrFrameById } from "./ocr-frame";
import { assertToolPermission } from "./permissions";

export const getEvidenceSchema: ToolDefinition = {
  name: "get_evidence",
  description:
    "获取时间范围或已检索时间线中的截图证据。兼容 range_id/limit 和 timeline_id/max_items。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string", description: "resolve_time_range 返回的 range_id" },
      timeline_id: {
        type: "string",
        description: "get_timeline 或 search_topic 返回的 timeline_id",
      },
      limit: { type: "integer", default: 12 },
      max_items: { type: "integer", default: 12 },
    },
    required: [],
  },
};

export async function getEvidence(
  context: ToolContext,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertToolPermission(context, "screenshotEvidence", "get_evidence");
  const rangeId = args.range_id ? String(args.range_id) : "";
  const timelineId = args.timeline_id ? String(args.timeline_id) : "";
  const maxItems = Math.min(Math.max(Number(args.max_items ?? args.limit) || 12, 1), 30);

  const repository = new ActivityRepository(context.db);
  let timeline = timelineId ? context.timelines.get(timelineId) : undefined;

  if (!timeline && rangeId) {
    const range = context.ranges.get(rangeId);
    if (!range) return { error: `unknown range_id: ${rangeId}` };
    timeline = repository.buildTimeline(range, { limit: 100 });
  }

  if (!timeline) {
    return {
      error: timelineId
        ? `unknown timeline_id: ${timelineId}`
        : "range_id or timeline_id is required",
    };
  }

  const evidence = repository.sampleEvidenceForSegments(timeline, 1, maxItems);
  const evidenceWithPaths = [];
  for (const e of evidence) {
    let thumbPath = e.contentPreview || "";
    if (thumbPath.startsWith("captures/") || thumbPath.startsWith("captures\\")) {
      thumbPath = thumbPath.slice(9);
    }

    const sourceId = e.sourceId;
    if (!sourceId) {
      throw new Error(
        `screenshot evidence is missing sourceId at ${formatLocalDateTime(e.timestamp)}`,
      );
    }
    const ocr = await ocrFrameById(context, repository, sourceId);
    evidenceWithPaths.push({
      type: e.type,
      timestamp: formatLocalDateTime(e.timestamp),
      timezone: LOCAL_TIME_ZONE,
      title: e.title,
      content_preview: e.contentPreview,
      contentPreview: e.contentPreview,
      source_id: sourceId,
      sourceId,
      ocr_text: ocr.text,
      ocr_confidence: ocr.confidence,
      process_name: ocr.process_name,
      window_title: ocr.window_title,
      thumbnail_url: thumbPath ? `/api/screenshots/${thumbPath}` : null,
    });
  }

  return {
    range_id: rangeId || undefined,
    timeline_id: timelineId || undefined,
    evidence: evidenceWithPaths,
  };
}
