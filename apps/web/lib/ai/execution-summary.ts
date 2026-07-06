import type { ExecutionResult, ExecutionStepResult } from "./plan-schema";

export function summarizeToolOutput(output: Record<string, unknown>): Record<string, unknown> {
  if (output.error) return { error: output.error };

  const summary: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(output)) {
    if (Array.isArray(value)) {
      summary[key] = {
        count: value.length,
        sample: value.slice(0, 5),
      };
    } else if (value && typeof value === "object") {
      summary[key] = value;
    } else {
      summary[key] = value;
    }
  }
  return summary;
}

export function collectExecutionWarnings(stepResults: ExecutionStepResult[]): string[] {
  return stepResults
    .filter((step) => step.status === "failed" || step.error)
    .map((step) => `${step.capability} 执行失败：${step.error || "未知错误"}`);
}

export function executionStatus(stepResults: ExecutionStepResult[]): ExecutionResult["status"] {
  if (stepResults.length === 0) return "skipped";
  if (stepResults.every((step) => step.status === "completed")) return "completed";
  if (stepResults.every((step) => step.status === "failed")) return "failed";
  return "partial";
}
