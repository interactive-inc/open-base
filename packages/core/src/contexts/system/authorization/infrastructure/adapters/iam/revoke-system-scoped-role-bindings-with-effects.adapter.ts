import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { RevokeSystemScopedRoleBindingAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/revoke-system-scoped-role-binding.adapter"

type Props = Readonly<{
  actorAccountId: string
  targetAccountId: string
  resourceType: string
  resourceId: string
  requiredPermissionKey: string
  managerPermissionKey: string
  bindingIds: ReadonlyArray<string>
  invitationRelatedResourceIds: ReadonlyArray<string>
  invitationIds: ReadonlyArray<string>
  now: Date
  effects: ReadonlyArray<D1PreparedStatement>
  auditStatements: ReadonlyArray<D1PreparedStatement>
  invitationAuditStatements: ReadonlyArray<D1PreparedStatement>
}>

/** 外部effectも含むD1 batchで、System role履歴と監査を原子的に確定する。 */
export class RevokeSystemScopedRoleBindingsWithEffectsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<"revoked" | "forbidden" | "conflict" | "last_manager" | Error> {
    const c = props
    const bindingIds = JSON.stringify(c.bindingIds)
    const invitationIds = JSON.stringify(c.invitationIds)
    const relatedResourceIds = JSON.stringify(c.invitationRelatedResourceIds)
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
           JOIN system_iam_role_permissions actor_permission ON actor_permission.role_id = actor_binding.role_id
           WHERE actor.id = ${c.actorAccountId} AND actor.status = 'active' AND actor.closed_at IS NULL
             AND actor_binding.revoked_at IS NULL
             AND (actor_binding.resource_type IS NULL OR
               (actor_binding.resource_type = ${c.resourceType} AND actor_binding.resource_id = ${c.resourceId}))
             AND actor_permission.permission_key = ${c.requiredPermissionKey}
         )) AND NOT EXISTS (
           SELECT 1 FROM system_role_bindings current
           WHERE current.account_id = ${c.targetAccountId} AND current.resource_type = ${c.resourceType} AND current.resource_id = ${c.resourceId}
             AND current.revoked_at IS NULL
             AND current.id NOT IN (SELECT value FROM json_each(${bindingIds}))
         ) AND NOT EXISTS (
           SELECT 1 FROM json_each(${bindingIds}) expected
           WHERE NOT EXISTS (
             SELECT 1 FROM system_role_bindings current
             WHERE current.id = expected.value AND current.account_id = ${c.targetAccountId}
               AND current.resource_type = ${c.resourceType} AND current.resource_id = ${c.resourceId}
               AND current.revoked_at IS NULL
           )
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
           SELECT 1 FROM system_role_bindings current
           JOIN system_iam_role_permissions target_permission ON target_permission.role_id = current.role_id
           WHERE current.id IN (SELECT value FROM json_each(${bindingIds}))
             AND NOT EXISTS (
               SELECT 1 FROM system_role_bindings actor_role
               JOIN system_iam_role_permissions possessed ON possessed.role_id = actor_role.role_id
               WHERE actor_role.account_id = ${c.actorAccountId} AND actor_role.revoked_at IS NULL
                 AND (actor_role.resource_type IS NULL OR
                   (actor_role.resource_type = ${c.resourceType} AND actor_role.resource_id = ${c.resourceId}))
                 AND possessed.permission_key = target_permission.permission_key
             )
         )) AND (${c.actorAccountId} <> ${c.targetAccountId} OR json_array_length(${bindingIds}) = 0)
         THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      ...(c.invitationRelatedResourceIds.length === 0
        ? []
        : [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT CASE WHEN NOT EXISTS (
                 SELECT 1 FROM system_account_invitations invitation
                 WHERE invitation.resource_type = ${c.resourceType} AND invitation.resource_id = ${c.resourceId}
                   AND invitation.related_resource_id IN (SELECT value FROM json_each(${relatedResourceIds}))
                   AND invitation.accepted_by_account_id IS NULL AND invitation.revoked_at IS NULL
                   AND invitation.expires_at > ${now} AND invitation.created_at <= ${now}
                   AND (invitation.id NOT IN (SELECT value FROM json_each(${invitationIds})) OR (NOT EXISTS (
                     SELECT 1 FROM system_accounts admin_actor
                     JOIN system_role_bindings admin_binding ON admin_binding.account_id = admin_actor.id
                     JOIN system_iam_role_permissions admin_permission
                       ON admin_permission.role_id = admin_binding.role_id
                     WHERE admin_actor.id = ${c.actorAccountId} AND admin_actor.status = 'active'
                       AND admin_actor.closed_at IS NULL AND admin_binding.revoked_at IS NULL
                       AND admin_binding.resource_type IS NULL
                       AND admin_permission.permission_key = 'system:admin'
                   ) AND EXISTS (
                     SELECT 1 FROM system_iam_role_permissions target_permission
                     WHERE target_permission.role_id = invitation.role_id AND NOT EXISTS (
                       SELECT 1 FROM system_role_bindings actor_role
                       JOIN system_iam_role_permissions actor_permission
                         ON actor_permission.role_id = actor_role.role_id
                       WHERE actor_role.account_id = ${c.actorAccountId} AND actor_role.revoked_at IS NULL
                         AND (actor_role.resource_type IS NULL OR
                           (actor_role.resource_type = ${c.resourceType} AND actor_role.resource_id = ${c.resourceId}))
                         AND actor_permission.permission_key = target_permission.permission_key
                     )
                   )))
               ) AND NOT EXISTS (
                 SELECT 1 FROM json_each(${invitationIds}) expected
                 WHERE NOT EXISTS (
                   SELECT 1 FROM system_account_invitations invitation
                   WHERE invitation.id = expected.value
                     AND invitation.resource_type = ${c.resourceType} AND invitation.resource_id = ${c.resourceId}
                     AND invitation.related_resource_id IN (SELECT value FROM json_each(${relatedResourceIds}))
                     AND invitation.accepted_by_account_id IS NULL AND invitation.revoked_at IS NULL
                     AND invitation.expires_at > ${now} AND invitation.created_at <= ${now}
                 )
               ) THEN 1 ELSE json_extract('', '$') END AS ok`,
            ),
            toD1Statement(
              this.c.env.DB,
              sql`UPDATE system_account_invitations SET revoked_at = ${now}, updated_at = max(updated_at, ${now})
                 WHERE id IN (SELECT value FROM json_each(${invitationIds}))
                   AND resource_type = ${c.resourceType} AND resource_id = ${c.resourceId}
                   AND related_resource_id IN (SELECT value FROM json_each(${relatedResourceIds}))
                   AND accepted_by_account_id IS NULL AND revoked_at IS NULL
                   AND expires_at > ${now} AND created_at <= ${now}`,
            ),
            toD1Statement(
              this.c.env.DB,
              sql`SELECT CASE WHEN changes() = ${c.invitationIds.length} THEN 1 ELSE json_extract('', '$') END AS ok`,
            ),
            ...c.invitationAuditStatements,
          ]),
      ...c.effects,
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_role_bindings SET revoked_at = ${now}
         WHERE account_id = ${c.targetAccountId} AND id IN (SELECT value FROM json_each(${bindingIds}))
           AND revoked_at IS NULL AND created_at <= ${now}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = ${c.bindingIds.length} THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
    ]

    if (c.bindingIds.length > 0) {
      statements.push(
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
             SELECT 1 FROM system_role_bindings old
             JOIN system_iam_role_permissions permission ON permission.role_id = old.role_id
             WHERE old.id IN (SELECT value FROM json_each(${bindingIds}))
               AND permission.permission_key = ${c.managerPermissionKey}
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
      )
    }

    try {
      const results = await this.c.env.DB.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? "revoked"
        : new Error("System scoped role batch did not succeed")
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "last_manager"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        const allowed = await RevokeSystemScopedRoleBindingAdapter.canActorManage({
          database: this.c.env.DB,
          actorAccountId: c.actorAccountId,
          resourceType: c.resourceType,
          resourceId: c.resourceId,
          requiredPermissionKey: c.requiredPermissionKey,
        })

        if (allowed instanceof Error) {
          return allowed
        }

        return allowed ? "conflict" : "forbidden"
      }

      return caught instanceof Error ? caught : new Error("System scoped role batch failed")
    }
  }
}
