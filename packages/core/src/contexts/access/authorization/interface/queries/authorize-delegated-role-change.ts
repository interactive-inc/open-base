import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import { DelegatedRoleManagementService } from "@open-base/core/access/authorization/domain/services/delegated-role-management.service"
import { AuthorizeSystemRead } from "@open-base/core/access/authorization/interface/queries/authorize-system-read"
import type { SystemReadAuthentication } from "@open-base/core/access/identity/domain/values/system-read-authentication.value"
import { SystemSecretValue } from "@open-base/core/access/identity/domain/values/system-secret.value"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{
  authentication: SystemReadAuthentication
  stepUpToken: string
  managementPermission: string
  managedGroupIds: ReadonlyArray<string>
  targetAccountId: string
  role: Readonly<{ id: string; sensitive: boolean; privileged: boolean }>
  delegation: Readonly<{
    id: string
    managerAccountId: string
    groupId: string
    roleId: string
    permissionKeys: ReadonlyArray<string>
    startsAt: Date
    endsAt: Date
    revokedAt: Date | null
  }>
  change:
    | Readonly<{ kind: "grant" }>
    | Readonly<{
        kind: "revoke"
        binding: Readonly<{
          delegationId: string
          accountId: string
          groupId: string
          roleId: string
        }>
      }>
  /** 導入先が持つ委任、管理資格、機微・管理の区分、外す割り当ての出所を照合する文。 */
  authorityAssertions: ReadonlyArray<D1PreparedStatement>
}>

type Snapshot = Readonly<{ version: string; permissions: string }>

/** 導入先が管理委任に基づく個別の割り当てを保存するとき、監査と同じバッチで確かめる文を返す。 */
export class AuthorizeDelegatedRoleChange {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<
    | Readonly<{ principalId: string; assertions: ReadonlyArray<D1PreparedStatement> }>
    | ForbiddenError
    | UnavailableError
  > {
    const denied = new ForbiddenError("ロールを変更できません", "forbidden")
    const at = this.c.var.now()
    const stepUp = new SystemSecretValue({ value: props.stepUpToken })

    if (
      !stepUp.isWellFormed ||
      props.authorityAssertions.length === 0 ||
      props.authentication.machineCredentialId !== null
    ) {
      return denied
    }

    try {
      const actor = await new AuthorizeSystemRead(this.c).execute({
        authentication: props.authentication,
        at,
      })

      if (actor instanceof Error) {
        return new UnavailableError("本人の資格を読めません", "iam_unavailable", { cause: actor })
      }

      if (
        actor?.principalKind !== "human" ||
        actor.principalId === null ||
        !actor.permissionKeys.has(props.managementPermission) ||
        props.delegation.permissionKeys.some(
          (key) => key === props.managementPermission || !actor.permissionKeys.has(key),
        )
      ) {
        return denied
      }

      const hash = await stepUp.hash()
      const actorAssertions = actor.assertions(at)

      if (hash instanceof Error || actorAssertions instanceof Error) {
        return new UnavailableError("本人の資格を確認できません", "iam_unavailable", {
          cause: hash instanceof Error ? hash : actorAssertions,
        })
      }

      const scope = this.scope(props, hash, at)
      const snapshot = await toD1Statement(this.c.env.DB, scope).first<Snapshot>()

      if (snapshot === null || !this.allows(props, snapshot, at)) {
        return denied
      }

      const assertion = toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${scope}) current
          WHERE current.version = ${snapshot.version} AND current.permissions = ${snapshot.permissions}
        ) THEN 1 ELSE json_extract('{}','system_delegated_authorization_changed') END`,
      )

      return {
        principalId: actor.principalId,
        assertions: [...actorAssertions, assertion, ...props.authorityAssertions],
      }
    } catch (cause) {
      return new UnavailableError("管理委任の範囲を読めません", "iam_unavailable", { cause })
    }
  }

  private allows(props: Props, snapshot: Snapshot, at: Date): boolean {
    return new DelegatedRoleManagementService().allows({
      delegation: props.delegation,
      actor: {
        accountId: props.authentication.accountId,
        active: true,
        managedGroupIds: props.managedGroupIds,
      },
      target: {
        accountId: props.targetAccountId,
        active: true,
        groupIds: [props.delegation.groupId],
      },
      role: {
        ...props.role,
        permissionKeys: z.array(z.string()).parse(JSON.parse(snapshot.permissions)),
      },
      change: props.change,
      at,
    })
  }

  /** 管理権限は本人への直接の付与に限る。所属は現在のグループの名簿、期限は保存時にもDBの時計で確かめる。 */
  private scope(props: Props, hash: string, at: Date): SQL {
    const until = Math.min(
      props.delegation.endsAt.getTime(),
      props.delegation.revokedAt?.getTime() ?? Infinity,
    )

    return sql`WITH clock AS (
      SELECT max(${at.getTime()}, round((julianday('now') - 2440587.5) * 86400000)) AS instant
    )
    SELECT json_array(target.updated_at, principal.id, principal.revision, role.updated_at) AS version,
      (SELECT json_group_array(permission_key) FROM (
        SELECT permission_key FROM system_iam_role_permissions WHERE role_id = role.id ORDER BY permission_key
      )) AS permissions
    FROM clock
    JOIN system_accounts target ON target.id = ${props.targetAccountId}
    JOIN system_principals principal ON principal.account_id = target.id
    JOIN system_iam_roles role ON role.id = ${props.role.id}
    JOIN system_step_up_grants step ON step.account_id = ${props.authentication.accountId} AND step.token_hash = ${hash}
    WHERE target.status = 'active' AND target.closed_at IS NULL AND target.created_at <= clock.instant
      AND principal.kind = 'human' AND principal.created_at <= clock.instant
      AND role.resource_type IS NULL AND role.created_at <= clock.instant
      AND step.issued_at <= clock.instant AND step.expires_at > clock.instant AND step.revoked_at IS NULL
      AND clock.instant < ${until}
      AND EXISTS (SELECT 1 FROM system_group_members member
        WHERE member.account_id = target.id AND member.group_id = ${props.delegation.groupId})
      AND EXISTS (SELECT 1 FROM system_role_bindings binding
        JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
        WHERE binding.account_id = ${props.authentication.accountId} AND binding.resource_type IS NULL
          AND binding.revoked_at IS NULL AND binding.created_at <= clock.instant
          AND permission.permission_key = ${props.managementPermission})`
  }
}
