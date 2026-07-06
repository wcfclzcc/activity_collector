import { describe, expect, it } from "vitest";
import { calculateMergedActiveSeconds } from "../analyze-focus-time";

describe("calculateMergedActiveSeconds", () => {
  it("does not double count overlapping timeline segments", () => {
    const seconds = calculateMergedActiveSeconds([
      {
        start: new Date("2026-06-16T12:00:00"),
        end: new Date("2026-06-16T13:00:00"),
      },
      {
        start: new Date("2026-06-16T12:30:00"),
        end: new Date("2026-06-16T13:30:00"),
      },
      {
        start: new Date("2026-06-16T14:00:00"),
        end: new Date("2026-06-16T14:15:00"),
      },
    ]);

    expect(seconds).toBe(105 * 60);
  });
});
