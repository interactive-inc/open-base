import type { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { ReadUsedStepUpGrant } from "@open-base/core/system/identity/interface/queries/read-used-step-up-grant"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { exists, sql, type SQL } from "drizzle-orm"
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

type Management = Readonly<{
  permission: string
  stepUpHash?: string
  connectorId?: string
}>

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
    return toD1Statement(this.c.env.DB, this.activeGuard(props))
  }

  /** 本人の記録を扱う操作で、読み書きと同じバッチに並べる。 */
  activeGuard(props: Props) {
    return abortUnless({
      database: this.c.var.database,
      condition: sql`EXISTS (${AuthorizeSystemRead.authorizationSql(props.authentication, props.at.getTime())})`,
      reason: "system_read_authorization_changed",
    })
  }

  /** 管理操作で、本人の資格、今の付与と、入口で使った再認証を一緒に確かめる。 */
  prepareManagement(props: Props & Management): D1PreparedStatement {
    const stepUp =
      props.stepUpHash === undefined
        ? sql`1`
        : exists(
            new ReadUsedStepUpGrant(this.c).current({
              accountId: props.authentication.accountId,
              tokenHash: props.stepUpHash,
              at: props.at,
            }),
          )

    return toD1Statement(
      this.c.env.DB,
      abortUnless({
        database: this.c.var.database,
        condition: sql`EXISTS (SELECT 1 FROM (${AuthorizeSystemRead.authorizationSql(props.authentication, props.at.getTime(), props)}) actor
        WHERE EXISTS (SELECT 1 FROM json_each(actor.permissions) WHERE value IN ('system:admin', ${props.permission}))) AND ${stepUp}`,
        reason: "system_read_authorization_changed",
      }),
    )
  }

  /**
   * 自分にも付くロールを編集すると、自分の権限も減り得る。変更前の権限で許可した上で、
   * 変更後は予定したロールと、変わらない付与元・ほかのロール・本人の資格を照合する。
   */
  async prepareRoleChange(props: Props & Readonly<{ stepUpHash: string; role: IamRoleEntity }>) {
    const snapshot = AuthorizeSystemRead.authorizationSql(
      props.authentication,
      props.at.getTime(),
      undefined,
      props.role.id,
    )

    const expected = await toD1Statement(
      this.c.env.DB,
      sql`SELECT actor.proof,actor.account_updated_at,
      EXISTS (SELECT 1 FROM system_role_bindings WHERE account_id=${props.authentication.accountId}
        AND role_id=${props.role.id} AND revoked_at IS NULL) AS direct
      FROM (${snapshot}) actor
      WHERE EXISTS (SELECT 1 FROM json_each(actor.permissions) WHERE value IN ('system:admin','iam:write'))`,
    )
      .first<{ proof: string; account_updated_at: number; direct: number }>()
      .catch((cause: unknown) => new Error("role authorization unavailable", { cause }))

    if (expected === null || expected instanceof Error) {
      return expected
    }

    // 直接割り当てた本人だけ認証版が 1 進む。部署とチームを通じて使う人は進めない。
    const current = AuthorizeSystemRead.authorizationSql(
      {
        ...props.authentication,
        tokenVersion: props.authentication.tokenVersion + expected.direct,
      },
      props.at.getTime(),
      undefined,
      props.role.id,
    )

    const updatedAt = expected.direct
      ? Math.max(expected.account_updated_at, props.role.updatedAt.getTime())
      : expected.account_updated_at

    const stepUp = new ReadUsedStepUpGrant(this.c).current({
      accountId: props.authentication.accountId,
      tokenHash: props.stepUpHash,
      at: props.at,
    })

    return toD1Statement(
      this.c.env.DB,
      abortUnless({
        database: this.c.var.database,
        condition: sql`EXISTS (SELECT 1 FROM (${current}) actor
        WHERE actor.proof = ${expected.proof} AND actor.account_updated_at = ${updatedAt})
        AND ${exists(stepUp)}
        AND EXISTS (SELECT 1 FROM system_iam_roles WHERE id = ${props.role.id}
          AND kind = 'custom' AND key = ${props.role.key} AND name = ${props.role.name}
          AND description IS ${props.role.description} AND resource_type IS ${props.role.resourceType}
          AND updated_at = ${props.role.updatedAt.getTime()}
          AND (SELECT json_group_array(permission_key) FROM (
            SELECT permission_key FROM system_iam_role_permissions WHERE role_id = ${props.role.id} ORDER BY permission_key
          )) = ${JSON.stringify(props.role.permissionKeys.toSorted())})`,
        reason: "system_read_authorization_changed",
      }),
    )
  }

  private static authorizationSql(
    authentication: SystemReadAuthentication,
    now: number,
    management?: Management,
    changingRoleId?: string,
  ): SQL {
    const accountTime = changingRoleId === undefined ? sql`account.updated_at` : sql`NULL`

    // 変更対象のロールだけは付与の識別子と範囲を比較し、権限の一覧と変更時刻は予定した値と別に比較する。
    const proofGrants =
      changingRoleId === undefined
        ? sql`grants`
        : sql`(
      SELECT DISTINCT id,role_id,resource_type,resource_id,created_at,revoked_at,key,kind,role_resource_type,role_created_at,
        CASE WHEN role_id <> ${changingRoleId} THEN updated_at END AS updated_at,
        CASE WHEN role_id <> ${changingRoleId} THEN permission_key END AS permission_key
      FROM grants ORDER BY id, permission_key)`

    const scoped =
      management?.connectorId === undefined
        ? sql`0`
        : sql`(resource_type = 'system:connector' AND resource_id = ${management.connectorId} AND
        (role_resource_type IS NULL OR role_resource_type = resource_type) AND permission_key = ${management.permission})`

    return sql`WITH evaluation AS (
  SELECT max(${now}, round((julianday('now')-2440587.5)*86400000)) AS at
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
SELECT account.updated_at AS account_updated_at, principal.id AS principal_id, principal.kind AS principal_kind, json_array(${accountTime}, principal.id, principal.kind, principal.revision,
  principal.created_at, principal.updated_at, principal.connector_id,
  credential.id, credential.updated_at, credential.last_used_at, credential.expires_at,
  identity.id, identity.provider, identity.subject, identity.created_at, identity.activated_at,
  connector.id, connector.revision,
  (SELECT json_group_array(json_array(id,role_id,resource_type,resource_id,created_at,revoked_at,
    key,kind,role_resource_type,role_created_at,updated_at,permission_key)) FROM ${proofGrants})) AS proof,
  (SELECT json_group_array(permission_key) FROM grants WHERE (resource_type IS NULL AND resource_id IS NULL
    AND role_resource_type IS NULL AND permission_key IS NOT NULL) OR ${scoped}) AS permissions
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
