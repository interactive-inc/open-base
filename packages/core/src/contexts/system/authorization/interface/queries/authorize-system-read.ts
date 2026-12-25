import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"
import { z } from "zod"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"

const snapshotSchema = z.object({
  principal_id: z.string().nullable(),
  principal_kind: z.string().nullable(),
  proof: z.string(),
  permissions: z.string(),
})
const permissionsSchema = z.array(z.string().min(1))

type Props = Readonly<{ authentication: SystemReadAuthentication; at: Date }>

/** 現在のBearer発行元・Session familyの未失効と権限を読み、開示監査の前後でも同じ資格と期限を要求する。 */
export class AuthorizeSystemRead {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (
      !Number.isSafeInteger(props.at.getTime()) ||
      props.at.getTime() < 0 ||
      !Number.isSafeInteger(props.authentication.tokenVersion) ||
      props.authentication.tokenVersion < 0 ||
      !Number.isSafeInteger(props.authentication.issuedAtMs) ||
      props.authentication.issuedAtMs < 0 ||
      !Number.isSafeInteger(props.authentication.expiresAtMs) ||
      props.authentication.expiresAtMs <= props.authentication.issuedAtMs
    ) {
      return new Error("read authentication is invalid")
    }

    try {
      // 発行元の照合と付与の読取を同じ batch で読み、往復を 1 回にする。
      const authorization = new SystemD1AuthorizationAdapter(this.c)

      const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
        toD1Statement(
          this.c.env.DB,
          AuthorizeSystemRead.authorizationSql(props.authentication, props.at.getTime()),
        ),
        authorization.statementForAccount(props.authentication.accountId),
      ])

      const current = batch2[0]
      const grants = batch2[1]
      const row = current?.results[0]

      if (row === undefined) {
        return null
      }

      const snapshot = snapshotSchema.parse(row)
      const permissions = permissionsSchema.parse(JSON.parse(snapshot.permissions))

      const canonical = authorization.resolveGraph(authorization.restoreForAccount(grants), {
        resource: null,
        at: new Date(Math.max(props.at.getTime(), this.c.var.wallTime())),
      })

      if (canonical === null || canonical instanceof Error) {
        return canonical
      }

      const keys = new Set(permissions)

      if (
        canonical.permissionKeys.size !== keys.size ||
        [...canonical.permissionKeys].some((key) => !keys.has(key))
      ) {
        return null
      }

      return {
        permissionKeys: keys,
        principalId: snapshot.principal_id,
        principalKind: snapshot.principal_kind,
        assertions: (now: Date): ReadonlyArray<D1PreparedStatement> | Error => {
          if (!Number.isSafeInteger(now.getTime()) || now.getTime() < props.at.getTime()) {
            return new Error("read authorization time changed")
          }

          return [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT CASE WHEN EXISTS (
            SELECT 1 FROM (${AuthorizeSystemRead.authorizationSql(props.authentication, now.getTime())}) current WHERE current.proof = ${snapshot.proof} AND current.permissions = ${snapshot.permissions}
          ) THEN 1 ELSE json_extract('{}','system_read_authorization_changed') END`,
            ),
          ]
        },
      }
    } catch (cause) {
      return new Error("read authorization unavailable", { cause })
    }
  }

  /**
   * 発行元とSession familyが今も有効なことだけを、書き込みと同じバッチで確かめる文を作る。権限を使わず、自分の記録だけを
   * 扱う操作に使う。同じ資格の並行した利用や、関係の無い権限の変更では断らない。
   */
  prepareActive(props: Props): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (${AuthorizeSystemRead.authorizationSql(props.authentication, props.at.getTime())})
        THEN 1 ELSE json_extract('{}','system_read_authorization_changed') END`,
    )
  }

  private static authorizationSql(authentication: SystemReadAuthentication, now: number): SQL {
    return sql`WITH evaluation AS (
  SELECT max(${now}, CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at
), grants AS (
  SELECT binding.id, binding.role_id, binding.resource_type, binding.resource_id,
    binding.created_at, binding.revoked_at, role.key, role.kind, role.resource_type AS role_resource_type,
    role.created_at AS role_created_at, role.updated_at, permission.permission_key
  FROM system_account_role_bindings binding JOIN system_iam_roles role ON role.id = binding.role_id
  LEFT JOIN system_iam_role_permissions permission ON permission.role_id = role.id
  WHERE binding.account_id = ${authentication.accountId} AND binding.created_at <= (SELECT at FROM evaluation)
    AND role.created_at <= (SELECT at FROM evaluation)
    AND (binding.revoked_at IS NULL OR (SELECT at FROM evaluation) < binding.revoked_at)
  ORDER BY binding.id, permission.permission_key
)
SELECT principal.id AS principal_id, principal.kind AS principal_kind, json_array(account.updated_at, principal.id, principal.kind, principal.revision,
  principal.created_at, principal.updated_at, principal.connector_id,
  credential.id, credential.updated_at, credential.last_used_at, credential.expires_at,
  identity.id, identity.provider, identity.subject, identity.created_at, identity.activated_at,
  connector.id, connector.revision,
  (SELECT json_group_array(json_array(id,role_id,resource_type,resource_id,created_at,revoked_at,
    key,kind,role_resource_type,role_created_at,updated_at,permission_key)) FROM grants)) AS proof,
  (SELECT json_group_array(permission_key) FROM grants WHERE resource_type IS NULL AND resource_id IS NULL
    AND role_resource_type IS NULL AND permission_key IS NOT NULL) AS permissions
FROM system_accounts account
LEFT JOIN system_principals principal ON principal.account_id = account.id
LEFT JOIN system_machine_credentials credential ON credential.principal_id = principal.id AND credential.id = ${authentication.machineCredentialId}
LEFT JOIN system_connectors connector ON connector.id = principal.connector_id
LEFT JOIN system_identity_bindings identity ON identity.account_id = account.id AND identity.id = ${authentication.identityBindingId}
WHERE account.id = ${authentication.accountId} AND account.status = 'active' AND account.closed_at IS NULL AND account.token_version = ${authentication.tokenVersion}
  AND account.created_at <= (SELECT at FROM evaluation) AND ${authentication.issuedAtMs} <= (SELECT at FROM evaluation) AND (SELECT at FROM evaluation) < ${authentication.expiresAtMs}
  AND (principal.id IS NULL OR principal.created_at <= (SELECT at FROM evaluation))
  AND ((${authentication.machineCredentialId} IS NULL AND (principal.id IS NULL OR principal.kind = 'human'))
    OR (${authentication.machineCredentialId} IS NOT NULL AND principal.kind IN ('agent','service','connector') AND credential.status = 'active'
      AND credential.revoked_at IS NULL AND credential.created_at <= ${authentication.issuedAtMs} AND credential.last_used_at >= ${authentication.issuedAtMs}
      AND credential.last_used_at <= (SELECT at FROM evaluation)
      AND (credential.expires_at IS NULL OR (credential.expires_at > ${authentication.issuedAtMs} AND credential.expires_at > (SELECT at FROM evaluation)))
      AND (principal.kind <> 'connector' OR connector.status = 'active')))
  AND (${authentication.identityBindingId} IS NULL OR (identity.id IS NOT NULL AND identity.created_at <= (SELECT at FROM evaluation)
    AND identity.activated_at IS NOT NULL AND identity.activated_at <= (SELECT at FROM evaluation) AND identity.revoked_at IS NULL))
  AND (${authentication.sessionFamilyId} IS NULL OR EXISTS (SELECT 1 FROM system_sessions session
    WHERE session.family_id = ${authentication.sessionFamilyId} AND session.account_id = account.id AND session.revoked_at IS NULL))`
  }
}
