import type { Context } from "@open-base/core/lib/database/execution-context"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  systemAccounts,
  systemIdentityBindings,
  systemIdentityProfiles,
  systemPasswordCredentials,
} from "@open-base/core/database/schema/system/identity/system-core"
import { systemPrincipals } from "@open-base/core/database/schema/system/identity/system-principal"
import { and, eq, isNull, sql } from "drizzle-orm"

export class SystemInvitedAccountRepository {
  constructor(private readonly c: Context) {}
  activeAccountCondition(input: Readonly<{ id: string; updatedAt: Date; tokenVersion: number }>) {
    const accountId = zAccountId.parse(input.id)

    return sql`EXISTS (SELECT 1 FROM ${systemAccounts} WHERE ${and(
      eq(systemAccounts.id, accountId),
      eq(systemAccounts.status, "active"),
      isNull(systemAccounts.closedAt),
      eq(systemAccounts.updatedAt, input.updatedAt),
      eq(systemAccounts.tokenVersion, input.tokenVersion),
    )})`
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
    const accountId = zAccountId.parse(input.accountId)
    const db = this.c.var.database

    return {
      accountCreation: input.reuseExistingAccount
        ? null
        : db.insert(systemAccounts).values({
            id: accountId,
            status: "active",
            createdAt: input.now,
            updatedAt: input.now,
          }),
      principalCreation: this.createHumanPrincipal({
        accountId: accountId,
        now: input.now,
      }),
      identityCreation: db.insert(systemIdentityBindings).values({
        id: input.identityId,
        accountId: input.accountId,
        provider: "password",
        subject: input.email,
        activatedAt: input.now,
        revokedAt: null,
        createdAt: input.now,
      }),
      identityProfileCreation: db.insert(systemIdentityProfiles).values({
        identityId: input.identityId,
        email: input.email,
        emailVerified: true,
        canReceiveEmail: true,
        lastUsedAt: null,
        updatedAt: input.now,
      }),
      passwordCredentialCreation: db.insert(systemPasswordCredentials).values({
        identityId: input.identityId,
        passwordHash: input.passwordHash,
        changedAt: input.now,
        createdAt: input.now,
        updatedAt: input.now,
      }),
    }
  }
  /**
   * 人の Account を作る保存 batch に、その Account の Human Principal を作る文を載せる。
   *
   * Human Principal が無い Account は、Human 認可を要求する操作で権限があっても拒否される。
   * 既にある Principal（機械主体を含む）は上書きせず、無いときだけ作る。Account 行より後ろへ置く。
   */
  private createHumanPrincipal(input: Readonly<{ accountId: string; now: Date }>) {
    const accountId = zAccountId.parse(input.accountId)

    return this.c.var.database
      .insert(systemPrincipals)
      .values({
        id: this.c.var.uuid(),
        accountId,
        kind: "human",
        name: accountId,
        connectorId: null,
        revision: 1,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing({ target: systemPrincipals.accountId })
  }
}
