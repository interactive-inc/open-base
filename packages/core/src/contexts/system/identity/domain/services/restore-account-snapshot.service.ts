import { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"

export type AccountSnapshot = Readonly<
  Pick<AccountEntity, "closedAt" | "createdAt" | "id" | "status" | "tokenVersion" | "updatedAt">
>

export class RestoreAccountSnapshotService {
  restore(...input: Parameters<typeof AccountEntity.create>) {
    const record = AccountEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({
      get closedAt() {
        return record.closedAt
      },
      get createdAt() {
        return record.createdAt
      },
      id: record.id,
      status: record.status,
      tokenVersion: record.tokenVersion,
      get updatedAt() {
        return record.updatedAt
      },
    } satisfies AccountSnapshot)
  }
}
