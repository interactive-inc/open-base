import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"

/**
 * 未失効のbrowser token交換用codeを一度だけ消費し、消費監査と同じbatchで確定する。
 * 発行元credentialのtoken versionと、発行元Session familyが現在も有効かを返し、交換側が照合する。
 * Session familyは、失効しておらず期限も切れていないSessionが残っているときだけ有効とする。
 */
export class ConsumeSystemBrowserLoginCodeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async consumeSystemBrowserLoginCode(
    codeHash: string,
    now: Date,
  ): Promise<
    | Readonly<{ accountId: AccountId; tokenVersion: number; sessionFamilyActive: boolean }>
    | null
    | Error
  > {
    try {
      const database = this.c.env.DB

      const row = await toD1Statement(
        database,
        sql`SELECT code.account_id,
                  code.token_version,
                  CASE
                    WHEN code.session_family_id IS NULL THEN 1
                    ELSE EXISTS (
                      SELECT 1 FROM system_sessions AS session
                      WHERE session.family_id = code.session_family_id
                        AND session.account_id = code.account_id
                        AND (session.revoked_at IS NULL OR session.revoked_at > ${now.getTime()})
                        AND session.expires_at > ${now.getTime()}
                    )
                  END AS session_family_active
           FROM system_browser_login_codes AS code
           WHERE code.code_hash = ${codeHash} AND code.expires_at > ${now.getTime()}
           LIMIT 1`,
      ).first<{ account_id: string; token_version: number; session_family_active: number }>()

      if (row === null) {
        return null
      }

      const accountId = zAccountId.safeParse(row.account_id)

      if (!accountId.success) {
        return new Error("invalid System AccountEntity ID")
      }

      if (!Number.isSafeInteger(row.token_version) || row.token_version < 0) {
        return new Error("invalid System browser login code token version")
      }

      const audit = createAuditEvent(this.c.var.uuid(), {
        actorAccountId: accountId.data,
        action: SYSTEM_AUDIT_ACTIONS.authBrowserLoginCodeConsumed,
        targetType: "account",
        targetId: accountId.data,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: now,
      })

      if (audit instanceof Error) {
        return audit
      }

      const statements = [
        toD1Statement(
          database,
          sql`DELETE FROM system_browser_login_codes
             WHERE code_hash = ${codeHash} AND account_id = ${accountId.data} AND expires_at > ${now.getTime()}`,
        ),
        toD1Statement(
          database,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
      ]

      const results = await database.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? Object.freeze({
            accountId: accountId.data,
            tokenVersion: row.token_version,
            sessionFamilyActive: Number(row.session_family_active) === 1,
          })
        : new Error("System browser login code consumption did not succeed")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to consume System browser login code")
    }
  }
}
