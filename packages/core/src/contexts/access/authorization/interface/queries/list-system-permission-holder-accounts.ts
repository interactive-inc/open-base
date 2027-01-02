import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  permissionKey: string
  resource: Readonly<{ type: string; id: string }> | null
}>

type Row = Readonly<{ account_id: string }>

/** 有効なrole割当でpermissionを保持するactive Accountを、global割当と指定resource割当から読む。 */
export class ListSystemPermissionHolderAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 申請の本人の権限を、判断する人の確認と同じ文でも確かめる。 */
  select(input: Props, at?: Date) {
    const effective =
      at === undefined
        ? sql``
        : sql`
      AND account.closed_at IS NULL AND account.created_at <= ${at.getTime()}
      AND binding.created_at <= ${at.getTime()}
      AND EXISTS (SELECT 1 FROM system_iam_roles role WHERE role.id = binding.role_id
        AND role.created_at <= ${at.getTime()} AND role.resource_type IS binding.resource_type)`

    return sql`SELECT DISTINCT binding.account_id
           FROM system_account_role_bindings binding
           INNER JOIN system_iam_role_permissions permission
             ON permission.role_id = binding.role_id AND permission.permission_key = ${input.permissionKey}
           INNER JOIN system_accounts account ON account.id = binding.account_id
           WHERE binding.revoked_at IS NULL
             AND account.status = 'active' ${effective}
             AND (
               (binding.resource_type IS NULL AND binding.resource_id IS NULL)
               OR (binding.resource_type = ${input.resource?.type ?? null} AND binding.resource_id = ${input.resource?.id ?? null})
             )`
  }

  async list(input: Props): Promise<ReadonlyArray<AccountIdValue["value"]> | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`${this.select(input)} ORDER BY binding.account_id`,
      ).all<Row>()

      if (!result.success) {
        return new Error("failed to list System permission holders")
      }

      return Object.freeze(
        result.results.map((row) => new AccountIdValue({ value: row.account_id }).value),
      )
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to list System permission holders")
    }
  }
}
