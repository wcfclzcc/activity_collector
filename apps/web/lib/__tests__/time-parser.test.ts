import { describe, expect, it } from "vitest";
import { parseTimeRange } from "../time-parser";

describe("parseTimeRange", () => {
  it("keeps explicit date labels in local calendar dates", () => {
    const result = parseTimeRange("生成 2026-06-16 的日报", new Date(2026, 6, 4));

    expect(result.timeRange.label).toBe("2026-06-16");
  });

  it("keeps explicit range labels in local calendar dates", () => {
    const result = parseTimeRange("总结 2026-06-09 到 2026-06-16", new Date(2026, 6, 4));

    expect(result.timeRange.label).toBe("2026-06-09到2026-06-16");
  });

  it("applies day-part hints to explicit dates", () => {
    const result = parseTimeRange("2026-06-16 下午我在 Code 里做了什么？", new Date(2026, 6, 4));

    expect(result.timeRange.label).toBe("2026-06-16下午");
    expect(result.timeRange.start.getHours()).toBe(12);
    expect(result.timeRange.end.getHours()).toBe(17);
  });
});
