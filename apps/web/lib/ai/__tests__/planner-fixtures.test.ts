import { describe, expect, it } from "vitest";
import {
  CUSTOM_CASES,
  DIRECT_CASES,
  QUICK_CASES,
  RECIPE_CASES,
} from "../__fixtures__/planner-cases";

describe("planner evaluation fixtures", () => {
  it("keeps representative generated questions for live model evaluation", () => {
    const cases = [...QUICK_CASES, ...RECIPE_CASES, ...CUSTOM_CASES, ...DIRECT_CASES];

    expect(QUICK_CASES).toHaveLength(10);
    expect(RECIPE_CASES).toHaveLength(10);
    expect(CUSTOM_CASES).toHaveLength(10);
    expect(DIRECT_CASES).toHaveLength(3);
    expect(new Set(cases.map((testCase) => testCase.question)).size).toBe(cases.length);
  });
});
