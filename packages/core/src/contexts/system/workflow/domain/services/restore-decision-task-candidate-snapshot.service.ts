import { DecisionTaskCandidateEntity } from "@open-base/core/system/workflow/domain/entities/decision-task-candidate.entity"

export type DecisionTaskCandidateSnapshot = Readonly<
  Pick<
    DecisionTaskCandidateEntity,
    | "accountId"
    | "eligibilityDigest"
    | "eligibleFrom"
    | "evidenceContext"
    | "evidenceId"
    | "evidenceKind"
    | "evidenceVersion"
    | "resolvedAt"
    | "source"
  >
>

export class RestoreDecisionTaskCandidateSnapshotService {
  restore(...input: Parameters<typeof DecisionTaskCandidateEntity.create>) {
    const record = DecisionTaskCandidateEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({
      accountId: record.accountId,
      eligibilityDigest: record.eligibilityDigest,
      eligibleFrom: record.eligibleFrom,
      evidenceContext: record.evidenceContext,
      evidenceId: record.evidenceId,
      evidenceKind: record.evidenceKind,
      evidenceVersion: record.evidenceVersion,
      get resolvedAt() {
        return record.resolvedAt
      },
      source: record.source,
    } satisfies DecisionTaskCandidateSnapshot)
  }
}
