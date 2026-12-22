import { DelegationEntity } from "@open-base/core/system/workflow/domain/entities/delegation.entity"

export type DelegationSnapshot = Readonly<
  Pick<DelegationEntity, "delegateAccountId" | "delegatorAccountId" | "isActiveAt">
>

export class RestoreDelegationSnapshotService {
  restore(...input: Parameters<typeof DelegationEntity.create>) {
    const record = DelegationEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({
      delegateAccountId: record.delegateAccountId,
      delegatorAccountId: record.delegatorAccountId,
      isActiveAt: record.isActiveAt.bind(record),
    } satisfies DelegationSnapshot)
  }
}
