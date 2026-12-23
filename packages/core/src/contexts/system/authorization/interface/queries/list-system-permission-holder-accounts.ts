import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

type Row = Readonly<{ account_id: unknown }>

/** 有効なrole割当でpermissionを保持するactive Accountを、global割当と指定resource割当から読む。 */
export class ListSystemPermissionHolderAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async list(
    input: Readonly<{
      permissionKey: string
      resource: Readonly<{ type: string; id: string }> | null
    }>,
  ): Promise<ReadonlyArray<AccountId> | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT binding.account_id
           FROM system_role_bindings binding
           INNER JOIN system_iam_role_permissions permission
             ON permission.role_id = binding.role_id AND permission.permission_key = ${input.permissionKey}
           INNER JOIN system_accounts account ON account.id = binding.account_id
           WHERE binding.revoked_at IS NULL
             AND account.status = 'active'
             AND (
               (binding.resource_type IS NULL AND binding.resource_id IS NULL)
               OR (binding.resource_type = ${input.resource?.type ?? null} AND binding.resource_id = ${input.resource?.id ?? null})
             )
           ORDER BY binding.account_id`,
      ).all<Row>()

      if (!result.success) {
        return new Error("failed to list System permission holders")
      }

      const accountIds: AccountId[] = []

      for (const row of result.results) {
        const accountId = zAccountId.safeParse(row.account_id)

        if (!accountId.success) {
          return new Error("invalid System Account ID")
        }

        accountIds.push(accountId.data)
      }

      return Object.freeze(accountIds)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to list System permission holders")
    }
  }
}
