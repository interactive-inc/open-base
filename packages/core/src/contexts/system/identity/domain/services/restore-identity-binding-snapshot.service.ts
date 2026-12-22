import { IdentityBindingEntity } from "@open-base/core/system/identity/domain/entities/identity-binding.entity"

export type IdentityBindingSnapshot = Readonly<
  Pick<
    IdentityBindingEntity,
    | "accountId"
    | "activatedAt"
    | "createdAt"
    | "id"
    | "provider"
    | "state"
    | "subject"
    | "revokedAt"
  >
>

export class RestoreIdentityBindingSnapshotService {
  restore(...input: Parameters<typeof IdentityBindingEntity.create>) {
    const record = IdentityBindingEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({
      accountId: record.accountId,
      get activatedAt() {
        return record.activatedAt
      },
      get createdAt() {
        return record.createdAt
      },
      id: record.id,
      provider: record.provider,
      state: record.state,
      subject: record.subject,
      get revokedAt() {
        return record.revokedAt
      },
    } satisfies IdentityBindingSnapshot)
  }
}
