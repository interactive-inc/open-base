import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { SessionFamilyId } from "@open-base/core/system/identity/domain/schemas/auth/session-family-id.schema"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/**
 * コードの発行を要求した認証。保存の時点でもAccountの世代と発行元が有効なことを照合し、
 * token versionとSession familyはcodeへ束縛して交換時にも照合する。
 */
type Origin = Readonly<{
  accountId: AccountId
  tokenVersion: number
  sessionFamilyId: SessionFamilyId | null
  machineCredentialId: string | null
  identityBindingId: string | null
}>

export type SystemBrowserLoginCodeCreation = "created" | "rejected"

/**
 * 発行要求の認証がまだ有効なときだけコードを保存する。
 * Account が有効で token version が入口で受け付けた値のまま、かつ発行元（Session family・
 * 機械credential・外部Identity）が失効していないことを INSERT の条件にする。
 * 失効は発行処理が取った時刻ではなく保存の時点の行で判定する。時刻を取った後に完了した
 * ログアウトは、それより後の時刻を刻むため、時刻との比較では見逃す。
 */
function insertStatement(
  input: Readonly<{ codeHash: string; origin: Origin; createdAt: number; expiresAt: number }>,
) {
  const { createdAt, expiresAt } = input
  return sql`INSERT INTO system_browser_login_codes
    (code_hash, account_id, token_version, session_family_id, created_at, expires_at)
  SELECT ${input.codeHash}, account.id, ${input.origin.tokenVersion}, ${input.origin.sessionFamilyId}, ${createdAt}, ${expiresAt}
  FROM system_accounts account
  WHERE account.id = ${input.origin.accountId}
    AND account.status = 'active'
    AND account.closed_at IS NULL
    AND account.token_version = ${input.origin.tokenVersion}
    AND (${input.origin.sessionFamilyId} IS NULL OR EXISTS (
      SELECT 1 FROM system_sessions session
      WHERE session.family_id = ${input.origin.sessionFamilyId}
        AND session.account_id = account.id
        AND session.revoked_at IS NULL
        AND session.expires_at > ${createdAt}
    ))
    AND (${input.origin.machineCredentialId} IS NULL OR EXISTS (
      SELECT 1 FROM system_principals principal
      INNER JOIN system_machine_credentials credential ON credential.principal_id = principal.id
      WHERE principal.account_id = account.id
        AND credential.id = ${input.origin.machineCredentialId}
        AND credential.status = 'active'
        AND credential.revoked_at IS NULL
        AND (credential.expires_at IS NULL OR credential.expires_at > ${createdAt})
    ))
    AND (${input.origin.identityBindingId} IS NULL OR EXISTS (
      SELECT 1 FROM system_identity_bindings identity
      WHERE identity.id = ${input.origin.identityBindingId}
        AND identity.account_id = account.id
        AND identity.activated_at IS NOT NULL
        AND identity.revoked_at IS NULL
    ))`
}

/** browser token交換用codeのhashとAccount、発行元credentialの束縛を短期間保存し、発行監査と同じbatchで確定する。 */
export class CreateSystemBrowserLoginCodeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createSystemBrowserLoginCode(
    input: Readonly<{
      codeHash: string
      origin: Origin
      createdAt: Date
      expiresAt: Date
    }>,
  ): Promise<SystemBrowserLoginCodeCreation | Error> {
    const audit = createAuditEvent({
      actorAccountId: input.origin.accountId,
      action: SYSTEM_AUDIT_ACTIONS.authBrowserLoginCodeCreated,
      targetType: "account",
      targetId: input.origin.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: input.createdAt,
    })
    if (audit instanceof Error) return audit

    try {
      const database = this.c.env.DB
      const statements = [
        toD1Statement(
          database,
          insertStatement({
            codeHash: input.codeHash,
            origin: input.origin,
            createdAt: input.createdAt.getTime(),
            expiresAt: input.expiresAt.getTime(),
          }),
        ),
        // 認証が失効していれば batch ごと取り消し、コードも成功監査も残さない。
        toD1Statement(
          database,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...openAuditWriter(this.c).prepareAppend(audit),
      ]
      const results = await database.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? "created"
        : new Error("System browser login code creation did not succeed")
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("malformed JSON")) return "rejected"

      return caught instanceof Error
        ? caught
        : new Error("failed to create System browser login code")
    }
  }
}
