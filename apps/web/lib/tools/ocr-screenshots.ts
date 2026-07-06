import { ActivityRepository } from "@/lib/repository";
import type { ToolContext, ToolDefinition } from "@/types/tools";
import { type FrameOcrResult, ocrFrameById } from "./ocr-frame";

export const ocrScreenshotsSchema: ToolDefinition = {
  name: "ocrScreenshots",
  description: "对指定截图做 OCR 提取文字，结果自动缓存。",
  parameters: {
    type: "object",
    properties: {
      screenshot_ids: { type: "array", items: { type: "string" } },
      max_count: { type: "integer", default: 30 },
      force_refresh: { type: "boolean", default: false },
    },
    required: ["screenshot_ids"],
  },
};

export async function ocrScreenshots(
  context: ToolContext,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const screenshotIds = Array.isArray(args.screenshot_ids) ? args.screenshot_ids.map(String) : [];
  const maxCount = Math.min(Math.max(Number(args.max_count) || 30, 1), 100);
  const forceRefresh = Boolean(args.force_refresh);
  if (screenshotIds.length === 0) {
    throw new Error("ocrScreenshots requires at least one screenshot_id");
  }

  const repository = new ActivityRepository(context.db);
  const results: FrameOcrResult[] = [];

  for (const sid of screenshotIds.slice(0, maxCount)) {
    results.push(await ocrFrameById(context, repository, sid, forceRefresh));
  }

  return { results };
}
