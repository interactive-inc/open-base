import { RoleBindingAssignmentService } from "@open-base/core/system/authorization/domain/services/role-binding-assignment.service"
import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import type { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { SystemD1AuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/system-authorization.adapter"

type PreparedSystemAccountProvisioning = Readonly<{
  accountId: AccountIdValue["value"]
  identityId: IdentityIdValue["value"]
  accountStatement: D1PreparedStatement
  identityStatements: ReadonlyArray<D1PreparedStatement>
}>

/** 新規Account・Identityと、選んだときだけRole Bindingを、一つのSystem変更単位として準備する。 */
export class SystemAccountProvisioning {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 未有効・失効済みも含め、登録済みのメールを新規登録へ使わせない。 */
  async hasRegisteredEmail(email: string): Promise<boolean | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 AS found FROM system_identity_profiles
         WHERE lower(email) = lower(${email}) LIMIT 1`,
      ).first<number>("found")

      return row !== null
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to check registered email")
    }
  }

  /**
   * 再送の照合に必要な登録情報だけを返す。認証や認可の判定には使わない。
   * `roleKey` が `null` なら、登録と同時に付けたロールが無いかを見る。登録の後に付けたロールは数えない。
   */
  async readRegistration(
    input: Readonly<{
      accountId: string
      roleKey: string | null
      provider: "password" | "passkey" | "google" | "github" | "oidc"
      subject: string | null
    }>,
  ): Promise<Readonly<{ email: string | null; hasExpectedRole: boolean }> | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity_profile.email,
                CASE WHEN ${input.roleKey} IS NULL THEN NOT EXISTS (
                  SELECT 1 FROM system_accounts AS registered
                  JOIN system_role_bindings AS binding
                    ON binding.account_id = registered.id AND binding.created_at = registered.created_at
                  WHERE registered.id = ${input.accountId}
                ) ELSE EXISTS (
                  SELECT 1 FROM system_role_bindings AS binding
                  JOIN system_iam_roles AS role ON role.id = binding.role_id
                  WHERE binding.account_id = ${input.accountId} AND binding.resource_type IS NULL
                    AND binding.revoked_at IS NULL AND role.key = ${input.roleKey}
                ) END AS has_expected_role
         FROM (SELECT 1) AS account
         LEFT JOIN system_identity_bindings AS identity
           ON identity.account_id = ${input.accountId} AND identity.provider = ${input.provider}
          AND (${input.subject} IS NULL OR identity.subject = ${input.subject}) AND identity.revoked_at IS NULL
         LEFT JOIN system_identity_profiles AS identity_profile
           ON identity_profile.identity_id = identity.id`,
      ).first<{ email: string | null; has_expected_role: number }>()

      return { email: row?.email ?? null, hasExpectedRole: row?.has_expected_role === 1 }
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read account registration")
    }
  }

  /** 登録と同時に割り当てられるか。ロールを割り当てられるロールは、登録と一度には渡さない。 */
  async canGrantInitialRole(
    actorAccountId: AccountIdValue["value"],
    role: IamRoleEntity,
    now: Date,
  ): Promise<boolean | Error> {
    if (role.resourceType !== null || role.canGrantRoles) {
      return false
    }

    const authorization = await new SystemD1AuthorizationAdapter(this.c).resolveForAccount({
      accountId: actorAccountId,
      resource: null,
      at: now,
    })

    if (authorization instanceof Error) {
      return authorization
    }

    if (authorization === null) {
      return false
    }

    return new RoleBindingAssignmentService().coversInitialPermissions(
      authorization.permissionKeys,
      role.permissionKeys,
    )
  }

  prepare(
    input: {
      actorAccountId: AccountIdValue["value"] | null
      email: string
      /** `null` ならロールを付けない。 */
      roleId: IamRoleIdValue["value"] | null
      now: Date
    } & (
      | Readonly<{ provider: "passkey"; subject?: never; passwordHash?: never }>
      | Readonly<{
          provider: "password" | "google" | "github" | "oidc"
          subject: string
          passwordHash: string | null
        }>
    ),
  ): PreparedSystemAccountProvisioning | Error {
    const accountId = new AccountIdValue({ value: this.c.var.uuid() }).value
    const identityId = new IdentityIdValue({ value: this.c.var.uuid() }).value

    const subject = IdentitySubjectValue.create(
      input.provider === "passkey" ? accountId : input.subject,
    )

    const passwordHash = input.provider === "passkey" ? null : input.passwordHash

    if (subject instanceof Error) {
      return new Error("invalid System provisioning identity")
    }

    if (
      !Number.isSafeInteger(input.now.getTime()) ||
      (input.provider === "password") !== (passwordHash !== null)
    ) {
      return new Error("invalid System provisioning input")
    }

    const afterJson = StableSystemAuditJsonValue.create({
      identity_id: identityId,
      identity_provider: input.provider,
      role_id: input.roleId,
      status: "active",
    })

    if (afterJson instanceof Error) {
      return afterJson
    }

    const auditEvent = SystemAuditEventValue.create(this.c.var.uuid(), {
      actorAccountId: input.actorAccountId,
      action: new SystemAuditActionValue({ name: "systemAccountProvisioned" }).value,
      targetType: "system:account",
      targetId: accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: input.now,
    })

    if (auditEvent instanceof Error) {
      return auditEvent
    }

    const database = this.c.env.DB

    const accountStatement = toD1Statement(
      database,
      accountChanges.registerAccount({ accountId, at: input.now.getTime() }),
    )

    const identityStatements = [
      toD1Statement(
        database,
        accountChanges.provisionHumanPrincipal({
          principalId: this.c.var.uuid(),
          accountId,
          // 主体の名前の上限は、メールアドレスの上限より短い。
          name: input.email.slice(0, 200),
          at: input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        sql`WITH actor_permissions AS (
             SELECT DISTINCT permission.permission_key AS key
             FROM system_accounts account
             INNER JOIN system_account_role_bindings binding ON binding.account_id = account.id
             INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
             WHERE account.id = ${input.actorAccountId} AND account.status = 'active'
               AND binding.resource_type IS NULL AND binding.revoked_at IS NULL
               AND binding.created_at <= ${input.now.getTime()}
           ), target_permissions AS (
             SELECT permission_key AS key FROM system_iam_role_permissions WHERE role_id = ${input.roleId}
           )
           SELECT CASE WHEN ${input.actorAccountId} IS NULL
             OR EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'system:admin')
             OR (
               EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'iam:write')
               AND NOT EXISTS (
                 SELECT 1 FROM target_permissions target
                 WHERE NOT EXISTS (
                   SELECT 1 FROM actor_permissions actor WHERE actor.key = target.key
                 )
               )
             )
           THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
      ),
      toD1Statement(
        database,
        accountChanges.provisionIdentity({
          id: identityId,
          accountId,
          provider: input.provider,
          subject: subject.value,
          createdAt: input.now.getTime(),
          activatedAt: input.provider === "passkey" ? null : input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        accountChanges.attachIdentityProfile({
          identityId,
          email: input.email,
          updatedAt: input.now.getTime(),
        }),
      ),
      ...(passwordHash === null
        ? []
        : [
            toD1Statement(
              database,
              accountChanges.storePassword({
                identityId,
                passwordHash: passwordHash,
                at: input.now.getTime(),
              }),
            ),
          ]),
      ...(input.roleId === null
        ? []
        : [
            toD1Statement(
              database,
              sql`INSERT INTO system_role_bindings
             (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
           VALUES (${this.c.var.uuid()}, ${accountId}, ${input.roleId}, NULL, NULL, ${input.now.getTime()}, NULL)`,
            ),
          ]),
      ...new SystemAuditWriter(this.c).prepareAppend(auditEvent),
    ]

    return Object.freeze({
      accountId,
      identityId,
      accountStatement,
      identityStatements: Object.freeze(identityStatements),
    })
  }
}
