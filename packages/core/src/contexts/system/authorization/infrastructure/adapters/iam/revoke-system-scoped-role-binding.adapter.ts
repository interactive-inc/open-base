import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import type { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"

type OperationOptions = Readonly<{
  actorAccountId: string
  targetAccountId: string
  binding: RoleBindingEntity
  resourceType: string
  resourceId: string
  requiredPermissionKey: string
  managerPermissionKey: string
  now: Date
  auditStatements: ReadonlyArray<D1PreparedStatement>
}>

/** Resource管理者によるSystem binding取消を、権限・残存管理者・監査と原子的に保存する。 */
export class RevokeSystemScopedRoleBindingAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  static async canActorManage(
    input: Readonly<{
      database: D1Database
      actorAccountId: string
      resourceType: string
      resourceId: string
      requiredPermissionKey: string
      targetRoleId?: string
    }>,
  ): Promise<boolean | Error> {
    try {
      const row = await toD1Statement(
        input.database,
        sql`SELECT (EXISTS (
             SELECT 1 FROM system_accounts admin_actor
             JOIN system_role_bindings admin_binding ON admin_binding.account_id = admin_actor.id
             JOIN system_iam_role_permissions admin_permission
               ON admin_permission.role_id = admin_binding.role_id
             WHERE admin_actor.id = ${input.actorAccountId} AND admin_actor.status = 'active'
               AND admin_actor.closed_at IS NULL AND admin_binding.revoked_at IS NULL
               AND admin_binding.resource_type IS NULL
               AND admin_permission.permission_key = 'system:admin'
           )
           OR EXISTS (
             SELECT 1 FROM system_accounts actor
             JOIN system_role_bindings actor_binding ON actor_binding.account_id = actor.id
             JOIN system_iam_role_permissions permission ON permission.role_id = actor_binding.role_id
             WHERE actor.id = ${input.actorAccountId} AND actor.status = 'active' AND actor.closed_at IS NULL
               AND actor_binding.revoked_at IS NULL
               AND (actor_binding.resource_type IS NULL OR
                 (actor_binding.resource_type = ${input.resourceType} AND actor_binding.resource_id = ${input.resourceId}))
               AND permission.permission_key = ${input.requiredPermissionKey}
               AND (${input.targetRoleId ?? null} IS NULL OR NOT EXISTS (
                 SELECT 1 FROM system_iam_role_permissions target_permission
                 WHERE target_permission.role_id = ${input.targetRoleId ?? null} AND NOT EXISTS (
                   SELECT 1 FROM system_role_bindings actor_role
                   JOIN system_iam_role_permissions actor_permission
                     ON actor_permission.role_id = actor_role.role_id
                   WHERE actor_role.account_id = ${input.actorAccountId} AND actor_role.revoked_at IS NULL
                     AND (actor_role.resource_type IS NULL OR
                       (actor_role.resource_type = ${input.resourceType} AND actor_role.resource_id = ${input.resourceId}))
                     AND actor_permission.permission_key = target_permission.permission_key
                 )
               ))
           )) AS allowed`,
      ).first<{ allowed: number }>()
      return row?.allowed === 1
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("System scoped role authorization failed")
    }
  }

  async execute(
    options: OperationOptions,
  ): Promise<"revoked" | "already_revoked" | "forbidden" | "not_found" | "last_manager" | Error> {
    const c = options
    const now = c.now.getTime()
    try {
      const statements = [
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN (EXISTS (
             SELECT 1 FROM system_accounts admin_actor
             JOIN system_role_bindings admin_binding ON admin_binding.account_id = admin_actor.id
             JOIN system_iam_role_permissions admin_permission
               ON admin_permission.role_id = admin_binding.role_id
             WHERE admin_actor.id = ${c.actorAccountId} AND admin_actor.status = 'active'
               AND admin_actor.closed_at IS NULL AND admin_binding.revoked_at IS NULL
               AND admin_binding.resource_type IS NULL
               AND admin_permission.permission_key = 'system:admin'
           )
           OR EXISTS (
               SELECT 1 FROM system_accounts actor
               JOIN system_role_bindings actor_binding ON actor_binding.account_id = actor.id
               JOIN system_iam_role_permissions permission ON permission.role_id = actor_binding.role_id
               WHERE actor.id = ${c.actorAccountId} AND actor.status = 'active' AND actor.closed_at IS NULL
                 AND actor_binding.revoked_at IS NULL
                 AND (actor_binding.resource_type IS NULL OR
                   (actor_binding.resource_type = ${c.resourceType} AND actor_binding.resource_id = ${c.resourceId}))
                 AND permission.permission_key = ${c.requiredPermissionKey}
                 AND NOT EXISTS (
                   SELECT 1 FROM system_iam_role_permissions target_permission
                   WHERE target_permission.role_id = ${c.binding.roleId} AND NOT EXISTS (
                     SELECT 1 FROM system_role_bindings actor_role
                     JOIN system_iam_role_permissions actor_permission
                       ON actor_permission.role_id = actor_role.role_id
                     WHERE actor_role.account_id = ${c.actorAccountId} AND actor_role.revoked_at IS NULL
                       AND (actor_role.resource_type IS NULL OR
                         (actor_role.resource_type = ${c.resourceType} AND actor_role.resource_id = ${c.resourceId}))
                       AND actor_permission.permission_key = target_permission.permission_key
                   )
                 )
             )) THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_role_bindings SET revoked_at = ${now}
             WHERE id = ${c.binding.id} AND account_id = ${c.targetAccountId} AND resource_type = ${c.resourceType} AND resource_id = ${c.resourceId}
               AND revoked_at IS NULL AND created_at <= ${now}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({ accountId: c.targetAccountId, at: now }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN NOT EXISTS (
               SELECT 1 FROM system_iam_role_permissions
               WHERE role_id = ${c.binding.roleId} AND permission_key = ${c.managerPermissionKey}
             ) OR EXISTS (
               SELECT 1 FROM system_role_bindings remaining
               JOIN system_accounts account ON account.id = remaining.account_id
               JOIN system_iam_role_permissions permission ON permission.role_id = remaining.role_id
               WHERE remaining.resource_type = ${c.resourceType} AND remaining.resource_id = ${c.resourceId}
                 AND remaining.revoked_at IS NULL AND account.status = 'active'
                 AND account.closed_at IS NULL AND permission.permission_key = ${c.managerPermissionKey}
             ) THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
        ...c.auditStatements,
      ]
      const results = await this.c.env.DB.batch(statements)
      return results.length === statements.length && results.every((result) => result.success)
        ? "revoked"
        : new Error("System scoped role revocation batch did not succeed")
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "last_manager"
      }
      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        const current = await toD1Statement(
          this.c.env.DB,
          sql`SELECT revoked_at FROM system_role_bindings WHERE id = ${c.binding.id}`,
        ).first<{ revoked_at: number | null }>()
        return current === null
          ? "not_found"
          : current.revoked_at !== null
            ? "already_revoked"
            : "forbidden"
      }
      return caught instanceof Error ? caught : new Error("System scoped role revocation failed")
    }
  }
}
