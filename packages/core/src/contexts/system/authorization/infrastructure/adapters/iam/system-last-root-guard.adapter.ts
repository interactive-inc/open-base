import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Context = Readonly<{
  database: D1Database
  /** Identityの失効では、対象がrootである場合だけ検査する。 */
  targetAccountId?: string
  /** 割当の削除では、対象ロールが現在rootを付与する場合だけ検査する。 */
  targetRoleId?: string
}>

/** ログイン可能な有効rootが残ることを、変更と同じbatchで検査する。 */
export class SystemLastRootGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(): D1PreparedStatement {
    return toD1Statement(
      this.c.database,
      sql`SELECT CASE WHEN (
         ${this.c.targetAccountId ?? null} IS NOT NULL AND NOT EXISTS (
           SELECT 1
           FROM system_role_bindings binding
           INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
           WHERE binding.account_id = ${this.c.targetAccountId ?? null}
             AND binding.resource_type IS NULL
             AND binding.resource_id IS NULL
             AND binding.revoked_at IS NULL
             AND permission.permission_key = 'system:admin'
         )
       ) OR (
         ${this.c.targetRoleId ?? null} IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM system_iam_role_permissions
           WHERE role_id = ${this.c.targetRoleId ?? null} AND permission_key = 'system:admin'
         )
       ) OR EXISTS (
         SELECT 1
         FROM system_accounts account
         INNER JOIN system_identity_bindings identity ON identity.account_id = account.id
         INNER JOIN system_role_bindings binding ON binding.account_id = account.id
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE account.status = 'active'
           AND account.closed_at IS NULL
           AND identity.activated_at IS NOT NULL
           AND identity.revoked_at IS NULL
           AND binding.resource_type IS NULL
           AND binding.resource_id IS NULL
           AND binding.revoked_at IS NULL
           AND permission.permission_key = 'system:admin'
       ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}
