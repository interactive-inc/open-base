import type { Context } from "@open-base/core/lib/database/execution-context"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemInvitedAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-invited-account.repository"

export class SystemInvitedAccount {
  private readonly accounts: SystemInvitedAccountRepository
  constructor(c: Context) {
    this.accounts = new SystemInvitedAccountRepository(c)
  }
  activeAccountCondition(
    snapshot: Readonly<{ id: string; updatedAt: Date; tokenVersion: number }> | null,
    accountId: string,
  ) {
    if (snapshot === null) {
      return undefined
    }

    if (
      snapshot.id !== accountId ||
      !Number.isSafeInteger(snapshot.updatedAt.getTime()) ||
      !Number.isSafeInteger(snapshot.tokenVersion)
    ) {
      return new Error("Invalid System account invitation consumption")
    }

    return this.accounts.activeAccountCondition(snapshot)
  }
  register(
    input: Readonly<{
      accountId: string
      reuseExistingAccount: boolean
      identityId: string
      email: string
      passwordHash: string
      now: Date
    }>,
  ) {
    if (
      !zAccountId.safeParse(input.accountId).success ||
      input.identityId.length < 1 ||
      input.identityId.length > 255 ||
      input.email.length < 3 ||
      input.email.length > 320 ||
      input.passwordHash.length < 1 ||
      !Number.isSafeInteger(input.now.getTime())
    ) {
      return new Error("Invalid System password account registration")
    }

    return this.accounts.register(input)
  }
}
