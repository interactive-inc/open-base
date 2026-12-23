import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import type { PasswordResetTokenHashValue } from "@open-base/core/system/identity/domain/values/password-reset-token-hash.value"

type Props = Readonly<{
  actorAccountId: string | null
  id: string
  tokenHash: PasswordResetTokenHashValue["value"]
  accountId: string
  identityId: string
  createdAt: Date
  expiresAt: Date
  metadataJson: string | null
}>

/** 新challengeと監査を同じD1 batchで確定する。既存challengeは設定完了まで維持する。 */
export class CreateSystemPasswordResetChallengeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createSystemPasswordResetChallenge(props: Props): Promise<void | Error> {
    const audit = SystemAuditEventValue.create(this.c.var.uuid(), {
      actorAccountId: props.actorAccountId,
      action: new SystemAuditActionValue({ name: "authPasswordResetRequested" }).value,
      targetType: "account",
      targetId: props.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: props.metadataJson,
      occurredAt: props.createdAt,
    })

    if (audit instanceof Error) {
      return audit
    }

    try {
      const database = this.c.env.DB
      const createdAt = props.createdAt.getTime()
      const expiresAt = props.expiresAt.getTime()

      const statements = [
        toD1Statement(
          database,
          sql`INSERT INTO system_password_reset_challenges
             (id, token_hash, account_id, identity_id, created_at, expires_at, used_at)
           VALUES (${props.id}, ${props.tokenHash}, ${props.accountId}, ${props.identityId}, ${createdAt}, ${expiresAt}, NULL)`,
        ),
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          database,
          sql`SELECT CASE WHEN EXISTS (
               SELECT 1 FROM system_password_reset_challenges
               WHERE id = ${props.id} AND token_hash = ${props.tokenHash} AND account_id = ${props.accountId} AND identity_id = ${props.identityId}
                 AND created_at = ${createdAt} AND expires_at = ${expiresAt} AND used_at IS NULL
             )
           THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
      ]

      const batchResults = await database.batch(statements)

      return batchResults.length === statements.length &&
        batchResults.every((entry) => entry.success)
        ? undefined
        : new Error("password reset challenge creation did not succeed")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to create password reset challenge")
    }
  }
}
