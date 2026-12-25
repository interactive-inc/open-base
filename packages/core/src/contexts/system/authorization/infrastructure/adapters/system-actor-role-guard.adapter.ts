import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type OperationOptions = Readonly<{
  actorAccountId: string
  permissionKeys?: ReadonlyArray<string>
  storedRoleId?: string | null
  /** 指定時は管理者以外の自己付与も拒否する。 */
  targetAccountId?: string | null
}>

/** 操作者の有効な全体権限と、保存前後のロールの全権限を同じ保存単位で照合する。 */
export class SystemActorRoleGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(options: OperationOptions): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH actor_permissions AS (
         SELECT DISTINCT permission.permission_key AS key
         FROM system_accounts account
         INNER JOIN system_account_role_bindings binding ON binding.account_id = account.id
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE account.id = ${options.actorAccountId}
           AND account.status = 'active'
           AND account.closed_at IS NULL
           AND binding.resource_type IS NULL
           AND binding.resource_id IS NULL
           AND binding.revoked_at IS NULL
       )
       SELECT CASE WHEN
         EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'system:admin')
         OR (
           EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'iam:write')
           AND (${options.targetAccountId ?? null} IS NULL OR ${options.actorAccountId} <> ${options.targetAccountId ?? null})
           AND NOT EXISTS (
             SELECT 1 FROM (
               SELECT CAST(value AS TEXT) AS key FROM json_each(${JSON.stringify(options.permissionKeys ?? [])})
               UNION
               SELECT permission_key AS key FROM system_iam_role_permissions WHERE role_id = ${options.storedRoleId ?? null}
             ) required_permission
             WHERE NOT EXISTS (
               SELECT 1 FROM actor_permissions actor
               WHERE actor.key = required_permission.key
             )
           )
         )
       THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
    )
  }
}
