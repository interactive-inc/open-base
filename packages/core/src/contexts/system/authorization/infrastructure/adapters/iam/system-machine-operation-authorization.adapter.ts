import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openSystemAccessTokenState } from "@open-base/core/system/identity/interface/operations/open-system-access-token-state"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-authorization.adapter"
import { roleBindingResourceSchema } from "@open-base/core/system/authorization/domain/schemas/iam/role-binding.schema"
import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import type { SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/ports/machine-actor"

type Context = SystemD1Context

/** 機械主体と対象scopeの現在の許可を確認し、変更のtransactionで同じ条件を再検査する。 */
export class SystemMachineOperationAuthorizationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    input: Readonly<{
      actor: SystemMachineOperationActor
      resource: Readonly<{ type: string; id: string }> | null
      permissions: ReadonlyArray<string>
      now: Date
    }>,
  ): Promise<ReadonlyArray<D1PreparedStatement> | "forbidden" | Error> {
    if (
      (input.resource !== null && !roleBindingResourceSchema.safeParse(input.resource).success) ||
      input.permissions.length === 0 ||
      input.permissions.length > 100 ||
      input.permissions.some((permission) => !permissionKeySchema.safeParse(permission).success)
    ) {
      return "forbidden"
    }
    const state = await openSystemAccessTokenState({ database: this.c.env.DB }).resolve({
      accountId: input.actor.accountId,
      tokenVersion: input.actor.tokenVersion,
      issuedAtMs: input.actor.issuedAtMs,
      machineCredentialId: input.actor.credentialId,
      sessionFamilyId: null,
      at: input.now,
    })
    if (state instanceof Error) return state
    if (state.kind === "rejected" || state.machine === null) return "forbidden"
    const authorization = await new SystemD1AuthorizationAdapter(this.c).resolveForAccount({
      accountId: input.actor.accountId,
      resource: input.resource,
      at: input.now,
    })
    if (authorization instanceof Error) return authorization
    if (
      authorization === null ||
      (!authorization.permissionKeys.has("system:admin") &&
        input.permissions.some((permission) => !authorization.permissionKeys.has(permission)))
    )
      return "forbidden"
    return [
      toD1Statement(
        this.c.env.DB,
        sql`WITH actor_permissions AS (
      SELECT DISTINCT permission.permission_key AS key
      FROM system_role_bindings binding
      JOIN system_iam_roles role ON role.id = binding.role_id
      JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
      WHERE binding.account_id = ${input.actor.accountId} AND binding.created_at <= ${input.now.getTime()} AND binding.revoked_at IS NULL
        AND role.resource_type IS binding.resource_type
        AND ((binding.resource_type IS NULL AND binding.resource_id IS NULL)
          OR (${input.resource?.type ?? null} IS NOT NULL AND binding.resource_type = ${input.resource?.type ?? null} AND binding.resource_id = ${input.resource?.id ?? null}))
    )
    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_accounts account
      JOIN system_principals principal ON principal.account_id = account.id
      JOIN system_machine_credentials credential ON credential.principal_id = principal.id
      LEFT JOIN system_connectors connector ON connector.id = principal.connector_id
      WHERE account.id = ${input.actor.accountId} AND account.status = 'active' AND account.token_version = ${input.actor.tokenVersion}
        AND credential.id = ${input.actor.credentialId} AND credential.status = 'active'
        AND credential.created_at <= ${input.actor.issuedAtMs} AND credential.created_at <= ${input.now.getTime()}
        AND credential.last_used_at >= ${input.actor.issuedAtMs}
        AND (credential.expires_at IS NULL OR (credential.expires_at > ${input.actor.issuedAtMs} AND credential.expires_at > ${input.now.getTime()}))
        AND principal.kind IN ('agent', 'service', 'connector')
        AND (principal.kind <> 'connector' OR connector.status = 'active')
    ) AND (
      EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'system:admin')
      OR NOT EXISTS (
        SELECT 1 FROM json_each(${JSON.stringify(input.permissions)}) required
        WHERE NOT EXISTS (SELECT 1 FROM actor_permissions WHERE key = required.value)
      )
    ) THEN 1 ELSE json_extract('{}', 'system_machine_authorization_changed') END AS ok`,
      ),
    ]
  }

  static rejected(cause: unknown): boolean {
    const visited = new Set<Error>()
    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]system_machine_authorization_changed['"]/i.test(
          error.message,
        )
      )
        return true
      visited.add(error)
    }
    return false
  }
}
