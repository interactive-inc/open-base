import { sql, type SQL } from "drizzle-orm"

type Input = Readonly<{
  actorAccountId: string
  accountId: string
  now: Date
  allowSelf: boolean
}>

/**
 * 資格を発行できるかを、照会時と保存時の同じ条件で確かめる。
 * bindings はアカウント別のロール付与を読む固定の表またはビュー。要求の値は識別子に使わない。
 * 保存時は不許可なら同じバッチのすべての書き込みを取り消す。
 */
export function credentialIssuanceCheck(input: Input, bindings: SQL, abort: boolean): SQL<number> {
  const now = input.now.getTime()
  return sql<number>`CASE WHEN
        EXISTS (SELECT 1 FROM system_accounts target
          WHERE target.id = ${input.accountId} AND target.status = 'active' AND target.closed_at IS NULL)
        AND EXISTS (SELECT 1 FROM system_accounts actor
          WHERE actor.id = ${input.actorAccountId} AND actor.status = 'active' AND actor.closed_at IS NULL)
        AND (
          (${Number(input.allowSelf)} = 1 AND ${input.actorAccountId} = ${input.accountId})
          OR EXISTS (SELECT 1 FROM ${bindings} binding
            INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
            INNER JOIN system_iam_roles role ON role.id = binding.role_id
            WHERE binding.account_id = ${input.actorAccountId} AND binding.resource_type IS NULL
              AND role.resource_type IS NULL AND role.created_at <= ${now}
              AND binding.revoked_at IS NULL AND binding.created_at <= ${now}
              AND permission.permission_key = 'system:admin')
          OR (
            EXISTS (SELECT 1 FROM ${bindings} binding
              INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
              INNER JOIN system_iam_roles role ON role.id = binding.role_id
              WHERE binding.account_id = ${input.actorAccountId} AND binding.resource_type IS NULL
                AND role.resource_type IS NULL AND role.created_at <= ${now}
                AND binding.revoked_at IS NULL AND binding.created_at <= ${now}
                AND permission.permission_key = 'iam:write')
            AND NOT EXISTS (SELECT 1 FROM ${bindings} target_binding
              INNER JOIN system_iam_role_permissions target_permission ON target_permission.role_id = target_binding.role_id
              WHERE target_binding.account_id = ${input.accountId} AND target_binding.revoked_at IS NULL
                AND NOT EXISTS (SELECT 1 FROM ${bindings} actor_binding
                  INNER JOIN system_iam_role_permissions actor_permission ON actor_permission.role_id = actor_binding.role_id
                  INNER JOIN system_iam_roles actor_role ON actor_role.id = actor_binding.role_id
                  WHERE actor_binding.account_id = ${input.actorAccountId} AND actor_binding.resource_type IS NULL
                    AND actor_role.resource_type IS NULL AND actor_role.created_at <= ${now}
                    AND actor_binding.revoked_at IS NULL AND actor_binding.created_at <= ${now}
                    AND actor_permission.permission_key = target_permission.permission_key))
          )
        )
        THEN 1 ELSE ${abort ? sql`abs(-9223372036854775808)` : sql`0`} END`
}
