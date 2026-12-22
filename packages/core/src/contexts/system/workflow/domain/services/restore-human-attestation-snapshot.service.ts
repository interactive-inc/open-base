import { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"

export type HumanAttestationSnapshot = Readonly<
  Pick<
    HumanAttestationEntity,
    | "action"
    | "actorAccountId"
    | "caseId"
    | "comment"
    | "decidedAt"
    | "delegationId"
    | "id"
    | "proposalDigest"
    | "representedAccountId"
    | "round"
    | "taskKey"
  >
>

export class RestoreHumanAttestationSnapshotService {
  restore(...input: Parameters<typeof HumanAttestationEntity.create>) {
    const record = HumanAttestationEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({
      action: record.action,
      actorAccountId: record.actorAccountId,
      caseId: record.caseId,
      comment: record.comment,
      get decidedAt() {
        return record.decidedAt
      },
      delegationId: record.delegationId,
      id: record.id,
      proposalDigest: record.proposalDigest,
      representedAccountId: record.representedAccountId,
      round: record.round,
      taskKey: record.taskKey,
    } satisfies HumanAttestationSnapshot)
  }
}
