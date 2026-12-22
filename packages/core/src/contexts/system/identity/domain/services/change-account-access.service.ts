import { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import type { AccountStatus } from "@open-base/core/system/identity/lib/authentication/account-status"

export class ChangeAccountAccessService {
  apply(current: Parameters<typeof AccountEntity.create>[0], status: AccountStatus, now: Date) {
    const account = AccountEntity.create(current)

    if (account instanceof Error) {
      return account
    }

    const changed =
      status === "active"
        ? account.activate(now)
        : status === "suspended"
          ? account.suspend(now)
          : account.lock(now)

    return changed instanceof Error
      ? changed
      : Object.freeze({
          status: changed.status,
          tokenVersion: changed.tokenVersion,
          updatedAt: changed.updatedAt,
        })
  }
}
