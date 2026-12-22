import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { iamRoleIdSchema } from "@open-base/core/system/authorization/lib/access/iam-role"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"

type OperationOptions = Readonly<{
  accountId: string
  roleId: string
  resourceType: string
  forbiddenPermissionKeys: ReadonlyArray<string>
}>

/** 条件が変われば必ず一行の SELECT が失敗し、後続の role binding を含む batch を戻す。 */
export class SystemRoleGrantGuardAdapter {
  constructor(private readonly c: Context) {}

  prepare(options: OperationOptions): BatchItem<"sqlite"> | Error {
    if (
      !zAccountId.safeParse(options.accountId).success ||
      !iamRoleIdSchema.safeParse(options.roleId).success ||
      options.resourceType.length < 3 ||
      options.resourceType.length > 100 ||
      options.forbiddenPermissionKeys.length > 100 ||
      options.forbiddenPermissionKeys.some((key) => key.length < 3 || key.length > 100)
    ) {
      return new Error("Invalid System role grant guard")
    }

    return this.c.var.database
      .select({
        grantGuard: sql<number>`json_extract(CASE WHEN
        EXISTS (SELECT 1 FROM system_accounts account
          WHERE account.id = ${options.accountId} AND account.status = 'active'
            AND account.closed_at IS NULL)
        AND EXISTS (SELECT 1 FROM system_iam_roles role
          WHERE role.id = ${options.roleId} AND role.resource_type = ${options.resourceType})
        AND NOT EXISTS (SELECT 1 FROM system_iam_role_permissions permission
          WHERE permission.role_id = ${options.roleId}
            AND permission.permission_key IN
              (SELECT value FROM json_each(${JSON.stringify(options.forbiddenPermissionKeys)})))
        THEN '{"ok":1}' ELSE 'system_role_grant_conflict'
      END, '$.ok')`,
      })
      .from(sql`(SELECT 1) AS system_role_grant_guard`)
  }
}
