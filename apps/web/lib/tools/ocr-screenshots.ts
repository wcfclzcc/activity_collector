import type { ToolDefinition, ToolContext } from "@/types/tools";
import { ActivityRepository } from "@/lib/repository";
import { ocrImage } from "@/lib/ocr";
import { CacheManager } from "@/lib/cache";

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
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const screenshotIds = Array.isArray(args.screenshot_ids) ? args.screenshot_ids.map(String) : [];
  const maxCount = Math.min(Math.max(Number(args.max_count) || 30, 1), 100);
  const forceRefresh = Boolean(args.force_refresh);

  const repository = new ActivityRepository(context.db);
  const results: Array<{
    screenshot_id: string;
    text: string;
    confidence: number;
    cached: boolean;
    error?: string;
  }> = [];

  for (const sid of screenshotIds.slice(0, maxCount)) {
    const cacheKey = CacheManager.generateCacheKey("ocrScreenshots", { screenshot_id: sid });

    if (!forceRefresh) {
      const cached = await CacheManager.get(cacheKey);
      if (cached) {
        results.push({ ...cached, screenshot_id: sid, cached: true } as any);
        continue;
      }
    }

    const frame = repository.getFrameById(parseInt(sid));
    if (!frame) {
      results.push({ screenshot_id: sid, text: "", confidence: 0, cached: false, error: "not found" });
      continue;
    }

    const imagePath = frame.keyPath || frame.thumbPath;
    if (!imagePath) {
      results.push({ screenshot_id: sid, text: "", confidence: 0, cached: false, error: "no path" });
      continue;
    }

    const ocrResult = await ocrImage(imagePath);
    const result = {
      screenshot_id: sid,
      text: ocrResult.text,
      confidence: ocrResult.confidence,
      cached: false,
    };

    await CacheManager.set(cacheKey, "ocrScreenshots", result);
    results.push(result);
  }

  return { results };
}
