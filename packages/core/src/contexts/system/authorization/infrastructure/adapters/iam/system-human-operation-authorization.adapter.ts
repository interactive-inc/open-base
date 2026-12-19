import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { zAccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"

type Context = SystemD1Context
type Snapshot = Readonly<{
  principal_id: string
  principal_revision: number
  account_updated_at: number
  grants: string
}>
type ActorQuery = Readonly<{
  accountId: string
  tokenVersion: number
  now: number
  permissions: string
  explicit: number
  sessionFamilyId: string | null
}>

function authorizedActor(v: ActorQuery): SQL {
  return sql`WITH grants AS (
  SELECT binding.id AS binding_id, binding.role_id, binding.created_at, binding.revoked_at,
    role.updated_at AS role_updated_at, permission.permission_key
  FROM system_role_bindings binding
  JOIN system_iam_roles role ON role.id = binding.role_id
  JOIN system_iam_role_permissions permission ON permission.role_id = role.id
  WHERE binding.account_id = ${v.accountId} AND binding.resource_type IS NULL AND binding.resource_id IS NULL
    AND role.resource_type IS NULL AND role.created_at <= ${v.now} AND binding.created_at <= ${v.now}
    AND (binding.revoked_at IS NULL OR ${v.now} < binding.revoked_at)
  ORDER BY binding.id, permission.permission_key
)
SELECT principal.id AS principal_id, principal.revision AS principal_revision,
  account.updated_at AS account_updated_at,
  (SELECT json_group_array(json_object('binding', binding_id, 'role', role_id,
    'created', created_at, 'revoked', revoked_at, 'updated', role_updated_at, 'permission', permission_key)) FROM grants) AS grants
FROM system_accounts account JOIN system_principals principal ON principal.account_id = account.id
WHERE account.id = ${v.accountId} AND account.status = 'active' AND account.closed_at IS NULL
  AND account.token_version = ${v.tokenVersion} AND principal.kind = 'human'
  AND account.created_at <= ${v.now} AND principal.created_at <= ${v.now}
  AND (${v.sessionFamilyId} IS NULL OR EXISTS (SELECT 1 FROM system_sessions session
    WHERE session.family_id = ${v.sessionFamilyId} AND session.account_id = account.id AND session.revoked_at IS NULL))
  AND ((${v.explicit} = 0 AND EXISTS (SELECT 1 FROM grants WHERE permission_key = 'system:admin'))
    OR NOT EXISTS (SELECT 1 FROM json_each(${v.permissions}) required
      WHERE NOT EXISTS (SELECT 1 FROM grants WHERE permission_key = required.value)))`
}

/** 人の現在のglobal権限を確認し、保存・結果読取のtransactionでも状態と付与元を照合する。 */
export class SystemHumanOperationAuthorizationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    input: Readonly<{
      accountId: string
      tokenVersion: number
      sessionFamilyId: string | null
      permissions: ReadonlyArray<string>
      now: Date
      requireExplicitPermissions?: boolean
    }>,
  ): Promise<
    | Readonly<{ principalId: string; assertions: ReadonlyArray<D1PreparedStatement> }>
    | "forbidden"
    | Error
  > {
    if (
      !zAccountId.safeParse(input.accountId).success ||
      !Number.isSafeInteger(input.tokenVersion) ||
      input.tokenVersion < 0 ||
      !Number.isSafeInteger(input.now.getTime()) ||
      input.now.getTime() < 0 ||
      input.permissions.length === 0 ||
      input.permissions.length > 100 ||
      input.permissions.some((permission) => !permissionKeySchema.safeParse(permission).success)
    )
      return "forbidden"
    const actor = authorizedActor({
      accountId: input.accountId,
      tokenVersion: input.tokenVersion,
      now: input.now.getTime(),
      permissions: JSON.stringify(input.permissions),
      explicit: input.requireExplicitPermissions === true ? 1 : 0,
      sessionFamilyId: input.sessionFamilyId,
    })
    try {
      const snapshot = await toD1Statement(this.c.env.DB, actor).first<Snapshot>()
      if (snapshot === null) return "forbidden"
      const assertion = toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM (${actor}) actor
        WHERE actor.principal_id = ${snapshot.principal_id} AND actor.principal_revision = ${snapshot.principal_revision}
          AND actor.account_updated_at = ${snapshot.account_updated_at} AND actor.grants = ${snapshot.grants})
        THEN 1 ELSE json_extract('{}', 'system_human_authorization_changed') END AS ok`,
      )
      return { principalId: snapshot.principal_id, assertions: [assertion] }
    } catch (cause) {
      return new Error("human operation authorization is unavailable", { cause })
    }
  }

  static rejected(cause: unknown): boolean {
    const visited = new Set<Error>()
    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]system_human_authorization_changed['"]/i.test(
          error.message,
        )
      )
        return true
      visited.add(error)
    }
    return false
  }
}
