import { getCache, setCache } from "./db/queries";

export class CacheManager {
  static generateCacheKey(toolName: string, params: Record<string, unknown>): string {
    const sorted = Object.keys(params)
      .sort()
      .reduce(
        (acc, key) => {
          acc[key] = params[key];
          return acc;
        },
        {} as Record<string, unknown>,
      );

    const hash = CacheManager.simpleHash(JSON.stringify(sorted));
    return `${toolName}:${hash}`;
  }

  static async get(key: string): Promise<Record<string, unknown> | null> {
    return getCache(key);
  }

  static async set(
    key: string,
    cacheType: string,
    result: Record<string, unknown>,
    inputHash?: string,
    timeRangeStart?: string,
    timeRangeEnd?: string,
  ): Promise<void> {
    await setCache(key, cacheType, result, inputHash, timeRangeStart, timeRangeEnd);
  }

  private static simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash |= 0;
    }
    return Math.abs(hash).toString(36);
  }
}
