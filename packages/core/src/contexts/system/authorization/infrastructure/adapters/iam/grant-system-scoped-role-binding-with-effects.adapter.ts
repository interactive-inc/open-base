import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { RevokeSystemScopedRoleBindingAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/revoke-system-scoped-role-binding.adapter"

type Props = Readonly<{
  actorAccountId: string
  targetAccountId: string
  bindingId: string
  roleId: string
  resourceType: string
  resourceId: string
  requiredPermissionKey: string
  forbiddenPermissionKey: string
  now: Date
  existing: boolean
  effects: ReadonlyArray<D1PreparedStatement>
  auditStatements: ReadonlyArray<D1PreparedStatement>
}>

/** 外部effectも含むD1 batchで、System role付与と監査を原子的に確定する。 */
export class GrantSystemScopedRoleBindingWithEffectsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<Readonly<{ bindingId: string; created: boolean }> | "forbidden" | "conflict" | Error> {
    const c = props
    const now = c.now.getTime()

    const statements: D1PreparedStatement[] = [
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
         )) AND EXISTS (
           SELECT 1 FROM system_accounts target
           WHERE target.id = ${c.targetAccountId} AND target.status = 'active' AND target.closed_at IS NULL
         ) AND EXISTS (
           SELECT 1 FROM system_iam_roles role
           WHERE role.id = ${c.roleId} AND role.resource_type = ${c.resourceType}
         ) AND NOT EXISTS (
           SELECT 1 FROM system_iam_role_permissions permission
           WHERE permission.role_id = ${c.roleId} AND permission.permission_key = ${c.forbiddenPermissionKey}
         ) AND (EXISTS (
             SELECT 1 FROM system_accounts admin_actor
             JOIN system_role_bindings admin_binding ON admin_binding.account_id = admin_actor.id
             JOIN system_iam_role_permissions admin_permission
               ON admin_permission.role_id = admin_binding.role_id
             WHERE admin_actor.id = ${c.actorAccountId} AND admin_actor.status = 'active'
               AND admin_actor.closed_at IS NULL AND admin_binding.revoked_at IS NULL
               AND admin_binding.resource_type IS NULL
               AND admin_permission.permission_key = 'system:admin'
           )
           OR NOT EXISTS (
           SELECT 1 FROM system_iam_role_permissions required
           WHERE required.role_id = ${c.roleId} AND NOT EXISTS (
             SELECT 1 FROM system_role_bindings actor_role
             JOIN system_iam_role_permissions possessed ON possessed.role_id = actor_role.role_id
             WHERE actor_role.account_id = ${c.actorAccountId} AND actor_role.revoked_at IS NULL
               AND (actor_role.resource_type IS NULL OR
                 (actor_role.resource_type = ${c.resourceType} AND actor_role.resource_id = ${c.resourceId}))
               AND possessed.permission_key = required.permission_key
           )
         )) AND NOT EXISTS (
           SELECT 1 FROM system_role_bindings current
           WHERE current.account_id = ${c.targetAccountId} AND current.resource_type = ${c.resourceType} AND current.resource_id = ${c.resourceId}
             AND current.revoked_at IS NULL AND (${c.existing ? 1 : 0} = 0 OR current.id <> ${c.bindingId} OR current.role_id <> ${c.roleId})
         ) AND (${c.existing ? 1 : 0} = 0 OR EXISTS (
           SELECT 1 FROM system_role_bindings expected
           WHERE expected.id = ${c.bindingId} AND expected.account_id = ${c.targetAccountId} AND expected.role_id = ${c.roleId}
             AND expected.resource_type = ${c.resourceType} AND expected.resource_id = ${c.resourceId}
             AND expected.revoked_at IS NULL
         )) THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      ...c.effects,
    ]

    if (!c.existing) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_role_bindings
             (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
           VALUES (${c.bindingId}, ${c.targetAccountId}, ${c.roleId}, ${c.resourceType}, ${c.resourceId}, ${now}, NULL)`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({ accountId: c.targetAccountId, at: now }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...c.auditStatements,
      )
    }

    try {
      const results = await this.c.env.DB.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? { bindingId: c.bindingId, created: !c.existing }
        : new Error("System scoped role grant batch did not succeed")
    } catch (caught) {
      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        const allowed = await RevokeSystemScopedRoleBindingAdapter.canActorManage({
          database: this.c.env.DB,
          actorAccountId: c.actorAccountId,
          resourceType: c.resourceType,
          resourceId: c.resourceId,
          requiredPermissionKey: c.requiredPermissionKey,
          targetRoleId: c.roleId,
        })

        if (allowed instanceof Error) {
          return allowed
        }

        return allowed ? "conflict" : "forbidden"
      }

      return caught instanceof Error ? caught : new Error("System scoped role grant failed")
    }
  }
}
