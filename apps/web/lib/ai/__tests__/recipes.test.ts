import { describe, expect, it } from "vitest";
import { ANALYSIS_RECIPES, getRecipeDescriptors } from "../recipes";

describe("analysis recipes", () => {
  it("defines required initial recipes", () => {
    expect(Object.keys(ANALYSIS_RECIPES)).toEqual(
      expect.arrayContaining([
        "quick_app_usage",
        "quick_activity_lookup",
        "daily_report",
        "weekly_report",
        "project_progress",
        "task_review",
        "focus_review",
        "work_session_review",
      ]),
    );
  });

  it("keeps recipe steps tied to capabilities", () => {
    for (const recipe of Object.values(ANALYSIS_RECIPES)) {
      expect(recipe.steps.length).toBeGreaterThan(0);
      expect(recipe.outputSections.length).toBeGreaterThan(0);
      for (const step of recipe.steps) {
        expect(step.capability).toBeTruthy();
        expect(step.reason).toBeTruthy();
      }
    }
  });

  it("exposes lightweight descriptors", () => {
    const descriptors = getRecipeDescriptors();
    expect(descriptors.length).toBe(Object.keys(ANALYSIS_RECIPES).length);
    expect(descriptors[0]).not.toHaveProperty("steps");
  });
});
