import { ActivityRepository } from "@/lib/repository";
import type { ToolContext, ToolDefinition } from "@/types/tools";

export const deduplicateScreenshotsSchema: ToolDefinition = {
  name: "deduplicateScreenshots",
  description: "基于 pHash 对截图去重，减少重复画面。",
  parameters: {
    type: "object",
    properties: {
      range_id: { type: "string" },
      similarity_threshold: { type: "integer", default: 6 },
    },
    required: ["range_id"],
  },
};

export function deduplicateScreenshots(
  context: ToolContext,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const rangeId = String(args.range_id || "");
  const threshold = Math.min(Math.max(Number(args.similarity_threshold) || 6, 1), 20);

  const range = context.ranges.get(rangeId);
  if (!range) {
    return { error: `unknown range_id: ${rangeId}` };
  }

  const repository = new ActivityRepository(context.db);
  const frames = repository.getFrames(range, 5000);

  const kept: string[] = [];
  const removed: string[] = [];
  const seenHashes: string[] = [];

  for (const frame of frames) {
    const frameId = String(frame.id);
    const phash = frame.phash;

    if (!phash) {
      kept.push(frameId);
      continue;
    }

    const isDup = seenHashes.some((seen) => hammingDistance(phash, seen) <= threshold);

    if (isDup) {
      removed.push(frameId);
    } else {
      kept.push(frameId);
      seenHashes.push(phash);
    }
  }

  return {
    kept_ids: kept,
    removed_ids: removed,
    total_before: frames.length,
    total_after: kept.length,
  };
}

function hammingDistance(hash1: string, hash2: string): number {
  if (hash1.length !== hash2.length) return Infinity;
  let distance = 0;
  for (let i = 0; i < hash1.length; i++) {
    if (hash1[i] !== hash2[i]) distance++;
  }
  return distance;
}
