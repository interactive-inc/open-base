import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemInvitedAccount } from "@open-base/core/system/identity/interface/operations/system-invited-account"
import { systemAccountInvitations } from "@open-base/core/database/schema/system/authorization/access-setup"
import { systemIamRoles } from "@open-base/core/database/schema/system/authorization/roles"
import { and, eq, gt, isNull, sql, type SQL } from "drizzle-orm"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { iamRoleIdSchema } from "@open-base/core/system/authorization/lib/access/iam-role"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/access/role-binding"
import { systemRoleBindings } from "@open-base/core/database/schema/system/authorization/roles"

export class SystemAccountInvitationRepository {
  constructor(private readonly c: Context) {}
  /** 招待の既読snapshotと現在のRoleを再検査する、原子的な受諾更新を準備する。 */
  consume(
    input: Readonly<{
      id: string
      storedToken: string
      expectedEmail: string | null
      roleId: string
      expectedUpdatedAt: Date
      expectedExpiresAt: Date
      expectedRoleUpdatedAt: Date
      expectedRoleResourceType: string | null
      acceptedByAccountId: string
      consumedAt: Date
      expectedExistingAccount: Readonly<{
        id: string
        updatedAt: Date
        tokenVersion: number
      }> | null
      /** 他contextの条件はSystemの条件へANDで追加し、緩和できない。 */
      additionalConditions: ReadonlyArray<SQL>
    }>,
  ) {
    const accountId = zAccountId.safeParse(input.acceptedByAccountId)

    if (
      input.id.length < 1 ||
      input.id.length > 255 ||
      input.storedToken.length < 1 ||
      input.storedToken.length > 255 ||
      input.roleId.length < 1 ||
      input.roleId.length > 255 ||
      !accountId.success ||
      [
        input.expectedUpdatedAt,
        input.expectedExpiresAt,
        input.expectedRoleUpdatedAt,
        input.consumedAt,
      ].some((date) => !Number.isSafeInteger(date.getTime()))
    ) {
      return new Error("Invalid System account invitation consumption")
    }

    const accounts = new SystemInvitedAccount(this.c)
    const existing = accounts.activeAccountCondition(input.expectedExistingAccount, accountId.data)

    if (existing instanceof Error) {
      return existing
    }

    return this.c.var.database
      .update(systemAccountInvitations)
      .set({ usedBy: input.acceptedByAccountId, updatedAt: input.consumedAt })
      .where(
        and(
          eq(systemAccountInvitations.id, input.id),
          eq(systemAccountInvitations.token, input.storedToken),
          sql`${systemAccountInvitations.email} IS ${input.expectedEmail}`,
          eq(systemAccountInvitations.roleId, input.roleId),
          eq(systemAccountInvitations.updatedAt, input.expectedUpdatedAt),
          eq(systemAccountInvitations.expiresAt, input.expectedExpiresAt),
          isNull(systemAccountInvitations.usedBy),
          isNull(systemAccountInvitations.revokedAt),
          gt(systemAccountInvitations.expiresAt, input.consumedAt),
          sql`EXISTS (SELECT 1 FROM ${systemIamRoles} WHERE ${and(
            eq(systemIamRoles.id, input.roleId),
            eq(systemIamRoles.updatedAt, input.expectedRoleUpdatedAt),
            sql`${systemIamRoles.resourceType} IS ${input.expectedRoleResourceType}`,
          )})`,
          existing,
          ...input.additionalConditions,
        ),
      )
  }
  /**
   * 招待受諾で作るSystem Account・Human Principal・Identity・Role bindingを同一batchに載せる。
   *
   * Human Principal が無い Account は、Human 認可を要求する操作で権限があっても拒否される。
   * 既存 Account を再利用するときは、既にある Principal（機械主体を含む）を上書きせず、無いときだけ作る。
   */
  registerPasswordAccount(
    input: Readonly<{
      accountId: string
      reuseExistingAccount: boolean
      identityId: string
      email: string
      passwordHash: string
      roleBindingId: string
      roleId: string
      resourceType: string | null
      resourceId: string | null
      now: Date
    }>,
  ) {
    if (
      !roleBindingIdSchema.safeParse(input.roleBindingId).success ||
      !iamRoleIdSchema.safeParse(input.roleId).success ||
      (input.resourceType === null) !== (input.resourceId === null) ||
      (input.resourceType !== null &&
        (!/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/.test(input.resourceType) ||
          input.resourceType.length > 100 ||
          input.resourceId === null ||
          input.resourceId.length < 1 ||
          input.resourceId.length > 255))
    ) {
      return new Error("Invalid System password account registration")
    }

    const accounts = new SystemInvitedAccount(this.c)
    const registration = accounts.register(input)

    if (registration instanceof Error) {
      return registration
    }

    const db = this.c.var.database

    return {
      ...registration,
      roleBindingCreation: db.insert(systemRoleBindings).values({
        id: input.roleBindingId,
        accountId: input.accountId,
        roleId: input.roleId,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        createdAt: input.now,
        revokedAt: null,
      }),
    }
  }
}
