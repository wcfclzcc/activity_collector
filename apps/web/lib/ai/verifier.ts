import type {
  ExecutionResult,
  FinalAnswerDraft,
  PlanningResult,
  VerificationResult,
} from "./plan-schema";

export function verifyAnswer(input: {
  draft: FinalAnswerDraft;
  execution: ExecutionResult;
  planning: PlanningResult;
}): VerificationResult {
  if (input.planning.routeType === "direct_answer") {
    return { status: "passed", claimChecks: [], warnings: [], requiredRevision: false };
  }

  if (input.planning.needsClarification) {
    return {
      status: input.execution.warnings.length > 0 ? "passed_with_warnings" : "passed",
      claimChecks: [],
      warnings: [...input.execution.warnings],
      requiredRevision: false,
    };
  }

  const claimChecks = input.draft.majorClaims.map((claim) => {
    const hasStepSupport = claim.sourceStepIds.some((stepId) =>
      input.execution.stepResults.some(
        (step) => step.stepId === stepId && step.status === "completed",
      ),
    );
    const hasEvidence = claim.evidenceRefs.length > 0 || input.execution.evidence.length > 0;
    const uncertain = claim.uncertainty !== "none";

    if (hasStepSupport || hasEvidence) {
      return {
        claim: claim.claim,
        status: "supported" as const,
        supportType: hasEvidence ? ("evidence_sample" as const) : ("activity_data" as const),
        supportSummary: hasEvidence
          ? "结论包含证据引用或执行结果证据。"
          : "结论可追溯到完成的执行步骤。",
      };
    }

    if (uncertain) {
      return {
        claim: claim.claim,
        status: "uncertain_ok" as const,
        supportType: "uncertain_marked" as const,
        supportSummary: "结论缺少直接证据，但已标注不确定性。",
      };
    }

    return {
      claim: claim.claim,
      status: "unsupported" as const,
      supportType: "unsupported" as const,
      supportSummary: "结论缺少执行步骤或证据支撑，且未标注不确定。",
    };
  });

  const unsupported = claimChecks.filter((check) => check.status === "unsupported");
  const warnings = [...input.execution.warnings];
  if (input.draft.majorClaims.length === 0) {
    warnings.push("活动类回答没有抽取到可检查的主要结论。");
  }
  if (unsupported.length > 0) {
    warnings.push(`存在 ${unsupported.length} 个主要结论缺少证据支撑。`);
  }
  const missingClaims = input.draft.majorClaims.length === 0;

  return {
    status:
      unsupported.length > 0 || missingClaims
        ? "failed"
        : warnings.length > 0
          ? "passed_with_warnings"
          : "passed",
    claimChecks,
    warnings,
    requiredRevision: unsupported.length > 0 || missingClaims,
  };
}

export function appendVerificationNotice(
  content: string,
  verification: VerificationResult,
): string {
  if (verification.status === "passed") return content;
  const notes = verification.warnings.map((warning) => `- ${warning}`).join("\n");
  if (!notes) return content;
  return `${content}\n\n### 证据检查提醒\n${notes}`;
}
