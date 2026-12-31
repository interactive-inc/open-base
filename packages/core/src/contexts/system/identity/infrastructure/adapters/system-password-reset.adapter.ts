import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { InvalidateSystemPasswordResetChallengesAdapter } from "@open-base/core/system/identity/infrastructure/adapters/invalidate-system-password-reset-challenges.adapter"
import { z } from "zod"

type ResetProps = Readonly<{
  actorAccountId: AccountIdValue["value"]
  targetAccountId: AccountIdValue["value"]
  passwordHash: string
  now: Date
  auditStatements: ReadonlyArray<D1PreparedStatement>
  additionalStatements?: ReadonlyArray<D1PreparedStatement>
}>

type SystemPasswordResetMutation = "reset" | "not_found" | "forbidden"

/** password credential変更とAccountEntity Session失効を同じSystem transactionで保存する。 */
export class SystemPasswordResetAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findIdentityIds(
    accountId: AccountIdValue["value"],
  ): Promise<ReadonlyArray<IdentityIdValue["value"]> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id
         FROM system_identity_bindings
         WHERE account_id = ${accountId}
           AND provider = 'password'
           AND activated_at IS NOT NULL
           AND revoked_at IS NULL
         ORDER BY created_at, id`,
      ).all<Readonly<{ id: string }>>()

      if (!rows.success) {
        return new Error("failed to read System password Identity")
      }

      const identityIds = z
        .custom<IdentityIdValue["value"]>((value) => IdentityIdValue.isValid(value))
        .array()
        .safeParse(rows.results.map((row) => row.id))

      return identityIds.success ? identityIds.data : identityIds.error
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System password Identity")
    }
  }

  async reset(props: ResetProps): Promise<SystemPasswordResetMutation | Error> {
    try {
      const now = props.now.getTime()

      const invalidation = new InvalidateSystemPasswordResetChallengesAdapter(this.c).prepare({
        accountId: props.targetAccountId,
        identityId: undefined,
        now: props.now,
      })

      const statements = [
        this.prepareActorAccountGuard(props.actorAccountId, props.targetAccountId),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_password_credentials
           SET password_hash = ${props.passwordHash},
               changed_at = max(changed_at + 1, ${now}),
               updated_at = max(updated_at + 1, ${now})
           WHERE identity_id IN (
               SELECT id FROM system_identity_bindings
               WHERE account_id = ${props.targetAccountId}
                 AND provider = 'password'
                 AND activated_at IS NOT NULL
                 AND revoked_at IS NULL
             )`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() > 0 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_accounts
           SET token_version = token_version + 1,
               updated_at = max(updated_at, ${now})
           WHERE id = ${props.targetAccountId} AND token_version < 9007199254740991`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        // 管理者による再設定は、端末も復旧コードも失った本人を救う手段でもある。二段階認証の登録と
        // 待機中のログインの challenge を同じbatchで消し、新しいパスワードだけでログインできるようにする。
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM system_totp_credentials WHERE account_id = ${props.targetAccountId}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM system_totp_login_challenges WHERE account_id = ${props.targetAccountId}`,
        ),
        toD1Statement(this.c.env.DB, invalidation),
        ...(props.additionalStatements ?? []),
        ...props.auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System password reset batch did not succeed")
      }

      return "reset"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (isAbortedByGuard(caught)) {
        const currentIdentityIds = await this.findIdentityIds(props.targetAccountId)

        if (currentIdentityIds instanceof Error) {
          return currentIdentityIds
        }

        if (currentIdentityIds.length === 0) {
          return "not_found"
        }

        return new Error("System password credential is inconsistent", { cause: caught })
      }

      return caught instanceof Error ? caught : new Error("failed to reset System password")
    }
  }

  private prepareActorAccountGuard(
    actorAccountId: AccountIdValue["value"],
    targetAccountId: AccountIdValue["value"],
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH actor_permissions AS (
         SELECT DISTINCT permission.permission_key AS key
         FROM system_accounts account
         INNER JOIN system_account_role_bindings binding ON binding.account_id = account.id
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE account.id = ${actorAccountId}
           AND account.status = 'active'
           AND binding.resource_type IS NULL
           AND binding.revoked_at IS NULL
       ), target_permissions AS (
         SELECT DISTINCT permission.permission_key AS key
         FROM system_account_role_bindings binding
         INNER JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE binding.account_id = ${targetAccountId} AND binding.revoked_at IS NULL
       )
       SELECT CASE WHEN
         EXISTS (SELECT 1 FROM actor_permissions WHERE key = 'system:admin')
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
    )
  }
}
