import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"

type Props = Readonly<{
  actorAccountId: string
  targetAccountId: string
  bindingId: string
  roleId: string
  resourceType: string
  resourceId: string
  requiredPermissionKey: string
  managerPermissionKey: string
  now: Date
  expectedBindings: ReadonlyArray<Readonly<{ id: string; roleId: string }>>
  auditStatements: ReadonlyArray<D1PreparedStatement>
}>

/** Resource上のrole置換を、live権限・履歴・Account版・監査とともに原子的に行う。 */
export class ReplaceSystemScopedRoleBindingAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<"replaced" | "forbidden" | "not_found" | "conflict" | "last_manager" | Error> {
    const c = props
    const now = c.now.getTime()
    const expectedBindings = JSON.stringify(c.expectedBindings)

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
           JOIN system_iam_role_permissions actor_permission ON actor_permission.role_id = actor_binding.role_id
           WHERE actor.id = ${c.actorAccountId} AND actor.status = 'active' AND actor.closed_at IS NULL
             AND actor_binding.revoked_at IS NULL
             AND (actor_binding.resource_type IS NULL OR
               (actor_binding.resource_type = ${c.resourceType} AND actor_binding.resource_id = ${c.resourceId}))
             AND actor_permission.permission_key = ${c.requiredPermissionKey}
         )) AND EXISTS (
           SELECT 1 FROM system_accounts target
           WHERE target.id = ${c.targetAccountId} AND target.status = 'active' AND target.closed_at IS NULL
         ) AND EXISTS (
           SELECT 1 FROM system_iam_roles role
           WHERE role.id = ${c.roleId} AND role.resource_type = ${c.resourceType}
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
           WHERE (required.role_id = ${c.roleId} OR required.role_id IN (
             SELECT old.role_id FROM system_role_bindings old
             WHERE old.account_id = ${c.targetAccountId} AND old.resource_type = ${c.resourceType} AND old.resource_id = ${c.resourceId}
               AND old.revoked_at IS NULL
           )) AND NOT EXISTS (
             SELECT 1 FROM system_role_bindings actor_role
             JOIN system_iam_role_permissions possessed ON possessed.role_id = actor_role.role_id
             WHERE actor_role.account_id = ${c.actorAccountId} AND actor_role.revoked_at IS NULL
               AND (actor_role.resource_type IS NULL OR
                 (actor_role.resource_type = ${c.resourceType} AND actor_role.resource_id = ${c.resourceId}))
               AND possessed.permission_key = required.permission_key
           )
         )) THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`WITH expected AS (
             SELECT json_extract(value, '$.id') AS id,
                    json_extract(value, '$.roleId') AS role_id
             FROM json_each(${expectedBindings})
           ), current AS (
             SELECT id, role_id FROM system_role_bindings
             WHERE account_id = ${c.targetAccountId} AND resource_type = ${c.resourceType} AND resource_id = ${c.resourceId}
               AND revoked_at IS NULL
           )
           SELECT CASE WHEN NOT EXISTS (
             SELECT 1 FROM current
             WHERE NOT EXISTS (
               SELECT 1 FROM expected
               WHERE expected.id = current.id AND expected.role_id = current.role_id
             )
           ) AND NOT EXISTS (
             SELECT 1 FROM expected
             WHERE NOT EXISTS (
               SELECT 1 FROM current
               WHERE current.id = expected.id AND current.role_id = expected.role_id
             )
           ) THEN 1 ELSE json_extract('{}', 'system_scoped_role_binding_conflict') END AS ok`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_role_bindings SET revoked_at = ${now}
         WHERE account_id = ${c.targetAccountId} AND resource_type = ${c.resourceType} AND resource_id = ${c.resourceId}
           AND revoked_at IS NULL AND created_at <= ${now}
           AND id IN (SELECT json_extract(value, '$.id') FROM json_each(${expectedBindings}))`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = ${c.expectedBindings.length} THEN 1 ELSE json_extract('{}', 'system_scoped_role_binding_conflict') END AS ok`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN NOT EXISTS (
           SELECT 1 FROM system_role_bindings old
           WHERE old.account_id = ${c.targetAccountId} AND old.resource_type = ${c.resourceType} AND old.resource_id = ${c.resourceId}
             AND old.revoked_at IS NULL
         ) THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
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
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN NOT EXISTS (
           SELECT 1 FROM system_role_bindings replaced
           JOIN system_iam_role_permissions prior_permission ON prior_permission.role_id = replaced.role_id
           WHERE replaced.account_id = ${c.targetAccountId} AND replaced.resource_type = ${c.resourceType}
             AND replaced.resource_id = ${c.resourceId} AND replaced.revoked_at = ${now}
             AND prior_permission.permission_key = ${c.managerPermissionKey}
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

    try {
      const results = await this.c.env.DB.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? "replaced"
        : new Error("System scoped role replacement batch did not succeed")
    } catch (caught) {
      if (
        caught instanceof Error &&
        caught.message.includes("system_scoped_role_binding_conflict")
      ) {
        return "conflict"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "last_manager"
      }

      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        return "forbidden"
      }

      return caught instanceof Error ? caught : new Error("System scoped role replacement failed")
    }
  }
}
