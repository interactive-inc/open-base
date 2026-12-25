import { systemAccountRoleBindings } from "@open-base/core/database/schema/system/authorization/system-account-role-binding"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { asc, eq } from "drizzle-orm"

type Props = Readonly<{ accountId: AccountIdValue["value"] }>

type Binding = Readonly<{
  id: string
  accountId: string
  /** ロールが付いたグループ。本人への割り当ては `null`。 */
  groupId: string | null
  roleId: string
  resource: Readonly<{ type: string; id: string }> | null
  createdAt: Date
  revokedAt: Date | null
}>

/** アカウントに付いたロールを、本人への割り当てと今いるグループへの割り当ての両方から、付いた順で返す。取り消したものも返す。 */
export class ReadAccountRoleBindings {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<Binding> | UnavailableError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAccountRoleBindings)
        .where(eq(systemAccountRoleBindings.accountId, props.accountId))
        .orderBy(asc(systemAccountRoleBindings.createdAt), asc(systemAccountRoleBindings.id))

      return rows.map((row) => ({
        id: row.id,
        accountId: row.accountId,
        groupId: row.groupId,
        roleId: row.roleId,
        resource:
          row.resourceType === null || row.resourceId === null
            ? null
            : { type: row.resourceType, id: row.resourceId },
        createdAt: row.createdAt,
        revokedAt: row.revokedAt,
      }))
    } catch (cause) {
      return new UnavailableError("ロールの割り当てを読めません", "iam_unavailable", { cause })
    }
  }
}
