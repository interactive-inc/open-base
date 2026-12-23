import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import type { PasswordResetTokenHashValue } from "@open-base/core/system/identity/domain/values/password-reset-token-hash.value"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

type Props = Readonly<{
  challengeId: string
  tokenHash: PasswordResetTokenHashValue["value"]
  accountId: string
  identityId: string
  accountTokenVersion: number
  passwordHash: string
  completedAt: Date
  metadataJson: string | null
}>

/** credential更新・AccountEntity version増加・全Session失効・challenge消費・監査を不可分にする。 */
export class CompleteSystemPasswordResetChallengeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async completeSystemPasswordResetChallenge(props: Props): Promise<boolean | Error> {
    const audit = SystemAuditEventValue.create(this.c.var.uuid(), {
      actorAccountId: null,
      action: new SystemAuditActionValue({ name: "authPasswordResetCompleted" }).value,
      targetType: "account",
      targetId: props.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: props.metadataJson,
      occurredAt: props.completedAt,
    })

    if (audit instanceof Error) {
      return audit
    }

    const completedAt = props.completedAt.getTime()

    try {
      const database = this.c.env.DB

      const challengeIsAvailable = sql`EXISTS (
      SELECT 1 FROM system_password_reset_challenges
      WHERE id = ${props.challengeId} AND token_hash = ${props.tokenHash} AND account_id = ${props.accountId} AND identity_id = ${props.identityId}
        AND used_at IS NULL AND created_at <= ${completedAt} AND expires_at >= ${completedAt}
    )`

      const statements = [
        toD1Statement(
          database,
          sql`UPDATE system_password_credentials
           SET password_hash = ${props.passwordHash},
               changed_at = max(changed_at + 1, ${completedAt}),
               updated_at = max(updated_at + 1, ${completedAt})
           WHERE identity_id = ${props.identityId} AND ${challengeIsAvailable}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_identity_bindings
           SET activated_at = coalesce(activated_at, ${completedAt})
           WHERE id = ${props.identityId} AND account_id = ${props.accountId} AND provider = 'password' AND revoked_at IS NULL
             AND ${challengeIsAvailable}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_identity_profiles
           SET email_verified = 1, updated_at = max(updated_at, ${completedAt})
           WHERE identity_id = ${props.identityId} AND ${challengeIsAvailable}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_accounts
           SET token_version = token_version + 1, updated_at = max(updated_at, ${completedAt})
           WHERE id = ${props.accountId} AND status = 'active' AND token_version = ${props.accountTokenVersion}
             AND ${challengeIsAvailable}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_sessions
           SET revoked_at = max(created_at, coalesce(rotated_at, created_at), ${completedAt})
           WHERE account_id = ${props.accountId} AND revoked_at IS NULL`,
        ),
        toD1Statement(
          database,
          sql`UPDATE system_password_reset_challenges
           SET used_at = max(created_at, ${completedAt})
           WHERE account_id = ${props.accountId} AND identity_id = ${props.identityId} AND used_at IS NULL
             AND ${challengeIsAvailable}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          database,
          sql`SELECT CASE WHEN
             EXISTS (
               SELECT 1 FROM system_password_reset_challenges
               WHERE id = ${props.challengeId} AND token_hash = ${props.tokenHash} AND account_id = ${props.accountId} AND identity_id = ${props.identityId}
                 AND used_at = max(created_at, ${completedAt})
             )
             AND EXISTS (
               SELECT 1 FROM system_accounts
               WHERE id = ${props.accountId} AND token_version = ${props.accountTokenVersion} + 1
             )
             AND EXISTS (
               SELECT 1 FROM system_identity_bindings
               WHERE id = ${props.identityId} AND account_id = ${props.accountId} AND activated_at IS NOT NULL AND revoked_at IS NULL
             )
             AND EXISTS (
               SELECT 1 FROM system_identity_profiles
               WHERE identity_id = ${props.identityId} AND email_verified = 1
             )
             AND NOT EXISTS (
               SELECT 1 FROM system_sessions WHERE account_id = ${props.accountId} AND revoked_at IS NULL
             )
           THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
      ]

      const batchResults = await database.batch(statements)

      return batchResults.length === statements.length &&
        batchResults.every((entry) => entry.success)
        ? true
        : new Error("password reset completion did not succeed")
    } catch (caught) {
      const failure =
        caught instanceof Error ? caught : new Error("failed to complete password reset")

      try {
        const available = await toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 AS available FROM system_password_reset_challenges
         WHERE id = ${props.challengeId} AND token_hash = ${props.tokenHash} AND account_id = ${props.accountId} AND identity_id = ${props.identityId}
           AND used_at IS NULL AND created_at <= ${completedAt} AND expires_at >= ${completedAt}`,
        ).first<number>("available")

        return available === null ? false : failure
      } catch {
        return failure
      }
    }
  }
}
