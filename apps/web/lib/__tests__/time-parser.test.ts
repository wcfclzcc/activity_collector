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

  it("parses Chinese numeral recent days", () => {
    const result = parseTimeRange("最近十天", new Date(2026, 6, 4, 15, 30));

    expect(result.timeRange.label).toBe("最近10天");
    expect(result.timeRange.start.getFullYear()).toBe(2026);
    expect(result.timeRange.start.getMonth()).toBe(5);
    expect(result.timeRange.start.getDate()).toBe(25);
  });

  it("parses explicit recent month ranges", () => {
    const result = parseTimeRange("最近一个月，做了哪些项目", new Date(2026, 6, 6, 18, 13));

    expect(result.explicit).toBe(true);
    expect(result.timeRange.label).toBe("最近1个月");
    expect(result.timeRange.start.getFullYear()).toBe(2026);
    expect(result.timeRange.start.getMonth()).toBe(5);
    expect(result.timeRange.start.getDate()).toBe(7);
    expect(result.timeRange.end.getFullYear()).toBe(2026);
    expect(result.timeRange.end.getMonth()).toBe(6);
    expect(result.timeRange.end.getDate()).toBe(6);
  });
});
