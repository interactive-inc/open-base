import {
  systemWorkActorRules,
  type SystemWorkActor,
  type SystemWorkAuthentication,
} from "@open-base/core/work/task/lib/work/system-work-actor-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

export type SystemWorkAuthorization = Readonly<{
  actor: SystemWorkActor
  authentication: SystemWorkAuthentication
  isAdmin: boolean
  permission: string
  assertions: () => ReadonlyArray<D1PreparedStatement> | SystemWorkItemError
}>
type Snapshot = Readonly<{
  principal_id: string
  kind: string
  step_up_id: string | null
  is_admin: number
  proof: string
}>
type AuthorizationParameters = Readonly<{
  accountId: string
  tokenVersion: number
  now: number
  credentialId: string | null
  issuedAt: number
  stepUpHash: string | null
  permission: string
  expiresAt: number
  identityBindingId: string | null
  sessionFamilyId: string | null
}>

function authorized(p: AuthorizationParameters) {
  return sql`WITH evaluation AS (SELECT max(${p.now}, CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at), grants AS (
  SELECT binding.id, binding.role_id, binding.created_at, binding.revoked_at, role.updated_at, permission.permission_key
  FROM system_role_bindings binding JOIN system_iam_roles role ON role.id=binding.role_id
  JOIN system_iam_role_permissions permission ON permission.role_id=role.id
  WHERE binding.account_id=${p.accountId} AND binding.resource_type IS NULL AND binding.resource_id IS NULL
    AND role.resource_type IS NULL AND role.created_at<=(SELECT at FROM evaluation) AND binding.created_at<=(SELECT at FROM evaluation)
    AND (binding.revoked_at IS NULL OR (SELECT at FROM evaluation)<binding.revoked_at) ORDER BY binding.id, permission.permission_key
)
SELECT principal.id AS principal_id, principal.kind, step_up.id AS step_up_id,
  EXISTS (SELECT 1 FROM grants WHERE permission_key='system:admin') AS is_admin,
  json_object('principal', principal.revision, 'account', account.updated_at,
    'identity', json_array(identity.id, identity.provider, identity.subject, identity.created_at, identity.activated_at),
    'credential', credential.updated_at, 'stepUp', step_up.last_used_at,
    'grants', (SELECT json_group_array(json_object('id',id,'role',role_id,'created',created_at,
      'revoked',revoked_at,'updated',updated_at,'permission',permission_key)) FROM grants)) AS proof
FROM system_accounts account JOIN system_principals principal ON principal.account_id=account.id
LEFT JOIN system_identity_bindings identity ON identity.id=${p.identityBindingId} AND identity.account_id=account.id
LEFT JOIN system_machine_credentials credential ON credential.id=${p.credentialId} AND credential.principal_id=principal.id
LEFT JOIN system_step_up_grants step_up ON step_up.account_id=account.id AND step_up.token_hash=${p.stepUpHash}
  AND step_up.issued_at<=(SELECT at FROM evaluation) AND (SELECT at FROM evaluation)<step_up.expires_at AND step_up.revoked_at IS NULL
  AND step_up.last_used_at IS NOT NULL AND step_up.last_used_at<=(SELECT at FROM evaluation)
WHERE (SELECT at FROM evaluation)<${p.expiresAt} AND account.id=${p.accountId} AND account.status='active' AND account.closed_at IS NULL AND account.token_version=${p.tokenVersion}
  AND account.created_at<=(SELECT at FROM evaluation) AND principal.created_at<=(SELECT at FROM evaluation) AND principal.kind IN ('human','agent')
  AND ((principal.kind='human' AND ${p.credentialId} IS NULL) OR (principal.kind='agent' AND credential.status='active'
    AND credential.revoked_at IS NULL AND credential.created_at<=${p.issuedAt} AND ${p.issuedAt}<=(SELECT at FROM evaluation)
    AND credential.last_used_at>=${p.issuedAt} AND credential.last_used_at<=(SELECT at FROM evaluation)
    AND (credential.expires_at IS NULL OR (SELECT at FROM evaluation)<credential.expires_at)))
  AND (${p.identityBindingId} IS NULL OR (identity.id IS NOT NULL AND identity.revoked_at IS NULL
    AND identity.created_at<=(SELECT at FROM evaluation) AND identity.activated_at IS NOT NULL
    AND identity.activated_at<=(SELECT at FROM evaluation)))
  AND (${p.stepUpHash} IS NULL OR (principal.kind='human' AND step_up.id IS NOT NULL))
  AND (${p.sessionFamilyId} IS NULL OR EXISTS (SELECT 1 FROM system_sessions session
    WHERE session.family_id=${p.sessionFamilyId} AND session.account_id=account.id AND session.revoked_at IS NULL))
  AND (EXISTS (SELECT 1 FROM grants WHERE permission_key='system:admin')
    OR (EXISTS (SELECT 1 FROM grants WHERE permission_key='system:work:read')
      AND EXISTS (SELECT 1 FROM grants WHERE permission_key=${p.permission})))`
}

/** 現在の主体・操作権限・再認証・Session familyの未失効を固定し、保存と開示の直前にも再検査する。 */
export class SystemWorkAuthorizationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async authorize(
    authentication: SystemReadAuthentication | undefined,
    input: Readonly<{ permission: string; stepUpToken: string | null }>,
  ): Promise<SystemWorkAuthorization | SystemWorkItemError> {
    if (authentication === undefined) {
      return new SystemWorkItemError("forbidden")
    }

    if (!/^system:work:(read|create|perform|review|manage)$/.test(input.permission)) {
      return new SystemWorkItemError("forbidden")
    }

    const hash =
      input.stepUpToken === null
        ? null
        : await new SystemPrincipalSecretService().hashRawSecret(input.stepUpToken)

    if (hash instanceof Error) {
      return new SystemWorkItemError("forbidden", hash)
    }

    const parameters = (now: Date): AuthorizationParameters => ({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      now: now.getTime(),
      credentialId: authentication.machineCredentialId ?? null,
      issuedAt: authentication.issuedAtMs,
      stepUpHash: hash,
      permission: input.permission,
      expiresAt: authentication.expiresAtMs,
      identityBindingId: authentication.identityBindingId,
      sessionFamilyId: authentication.sessionFamilyId,
    })

    const validTime = () => {
      const now = this.c.var.now().getTime()

      return (
        Number.isSafeInteger(now) &&
        now >= authentication.issuedAtMs &&
        now < authentication.expiresAtMs &&
        this.c.var.wallTime() < authentication.expiresAtMs
      )
    }

    if (!validTime()) {
      return new SystemWorkItemError("forbidden")
    }

    try {
      const snapshot = await toD1Statement(
        this.c.env.DB,
        authorized(parameters(this.c.var.now())),
      ).first<Snapshot>()

      if (snapshot === null) {
        return new SystemWorkItemError("forbidden")
      }

      const actor = systemWorkActorRules.schema.safeParse({
        accountId: authentication.accountId,
        principalId: snapshot.principal_id,
        kind: snapshot.kind,
      })

      const parsedAuthentication = systemWorkActorRules.systemWorkAuthenticationSchema.safeParse({
        tokenVersion: authentication.tokenVersion,
        credentialId: authentication.machineCredentialId ?? null,
        stepUpGrantId: snapshot.step_up_id,
      })

      if (!actor.success || !parsedAuthentication.success) {
        return new SystemWorkItemError("unavailable")
      }

      return Object.freeze({
        actor: actor.data,
        authentication: parsedAuthentication.data,
        isAdmin: snapshot.is_admin === 1,
        permission: input.permission,
        assertions: () => {
          if (!validTime()) {
            return new SystemWorkItemError("forbidden")
          }

          return [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM (${authorized(parameters(this.c.var.now()))}) current
            WHERE current.principal_id=${snapshot.principal_id} AND current.kind=${snapshot.kind} AND current.step_up_id IS ${snapshot.step_up_id}
              AND current.is_admin=${snapshot.is_admin} AND current.proof=${snapshot.proof})
            THEN 1 ELSE json_extract('{}','work_item_authorization_changed') END AS ok`,
            ),
          ]
        },
      })
    } catch (cause) {
      return new SystemWorkItemError("unavailable", cause)
    }
  }

  async recipient(accountId: string): Promise<SystemWorkActor | SystemWorkItemError> {
    try {
      const now = this.c.var.now().getTime()

      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT account.id AS accountId, principal.id AS principalId, principal.kind
        FROM system_accounts account JOIN system_principals principal ON principal.account_id=account.id
        WHERE account.id=${accountId} AND account.status='active' AND account.closed_at IS NULL
          AND principal.kind IN ('human','agent') AND account.created_at<=${now} AND principal.created_at<=${now}`,
      ).first()

      const actor = systemWorkActorRules.schema.safeParse(row)

      return actor.success ? actor.data : new SystemWorkItemError("invalid")
    } catch (cause) {
      return new SystemWorkItemError("unavailable", cause)
    }
  }
}
