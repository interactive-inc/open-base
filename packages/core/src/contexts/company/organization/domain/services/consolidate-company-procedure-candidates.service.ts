import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/organization/domain/values/workflow-step-candidate-snapshot.value"

export class ConsolidateCompanyProcedureCandidatesService {
  /** Accountごとに通常候補を優先し、双方の資格根拠を保持する。 */
  consolidate(
    candidates: ReadonlyArray<WorkflowStepCandidateSnapshot>,
  ): ReadonlyArray<WorkflowStepCandidateSnapshot> {
    const byAccount = new Map<
      WorkflowStepCandidateSnapshot["accountId"],
      WorkflowStepCandidateSnapshot
    >()

    for (const candidate of candidates) {
      const previous = byAccount.get(candidate.accountId)

      if (previous === undefined) {
        byAccount.set(candidate.accountId, candidate)

        continue
      }

      const preferred = previous.source === "primary" ? previous : candidate

      byAccount.set(candidate.accountId, {
        ...preferred,
        selectorsJson: JSON.stringify([
          ...JSON.parse(previous.selectorsJson),
          ...JSON.parse(candidate.selectorsJson),
        ]),
      })
    }

    return [...byAccount.values()]
  }
}
