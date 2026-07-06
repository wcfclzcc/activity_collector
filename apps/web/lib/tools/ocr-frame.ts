import { existsSync } from "node:fs";
import path from "node:path";
import { CacheManager } from "@/lib/cache";
import { ocrImage } from "@/lib/ocr";
import type { ActivityRepository } from "@/lib/repository";
import type { ToolContext } from "@/types/tools";
import { assertOcrPermission } from "./permissions";

export interface FrameOcrResult {
  screenshot_id: string;
  text: string;
  confidence: number;
  cached: boolean;
  process_name: string | null;
  window_title: string | null;
}

export async function ocrFrameById(
  context: ToolContext,
  repository: ActivityRepository,
  screenshotId: string,
  forceRefresh = false,
): Promise<FrameOcrResult> {
  const frameId = Number.parseInt(screenshotId, 10);
  if (!Number.isInteger(frameId)) {
    throw new Error(`invalid screenshot_id: ${screenshotId}`);
  }

  const frame = repository.getFrameById(frameId);
  if (!frame) {
    throw new Error(`screenshot not found: ${screenshotId}`);
  }

  const windowContext = repository.getFrameWindowContext(frameId);
  assertOcrPermission(context, windowContext);

  const cacheKey = CacheManager.generateCacheKey("ocrScreenshots", { screenshot_id: screenshotId });
  if (!forceRefresh) {
    const cached = await CacheManager.get(cacheKey);
    if (cached) {
      return {
        screenshot_id: screenshotId,
        text: String(cached.text ?? ""),
        confidence: Number(cached.confidence ?? 0),
        cached: true,
        process_name: windowContext.processName,
        window_title: windowContext.windowTitle,
      };
    }
  }

  const storedPath = frame.keyPath || frame.thumbPath;
  if (!storedPath) {
    throw new Error(`screenshot has no image path: ${screenshotId}`);
  }

  const imagePath = resolveCapturePath(context.captureRoot, storedPath);
  if (!existsSync(imagePath)) {
    throw new Error(`screenshot image not found: ${imagePath}`);
  }

  const ocrResult = await ocrImage(imagePath);
  const result = {
    screenshot_id: screenshotId,
    text: ocrResult.text,
    confidence: ocrResult.confidence,
    cached: false,
  };

  await CacheManager.set(cacheKey, "ocrScreenshots", result);

  return {
    ...result,
    process_name: windowContext.processName,
    window_title: windowContext.windowTitle,
  };
}

function resolveCapturePath(captureRoot: string, storedPath: string) {
  if (path.isAbsolute(storedPath)) return storedPath;
  const withoutCapturePrefix =
    storedPath.startsWith("captures/") || storedPath.startsWith("captures\\")
      ? storedPath.slice(9)
      : storedPath;
  return path.resolve(path.join(captureRoot, withoutCapturePrefix));
}
