import { openAuditWriter } from "@/contexts/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@/contexts/system/audit/domain/policies/create-audit-event.policy"
import { SystemCredentialIssuanceAuthorityAdapter } from "@/contexts/system/identity/infrastructure/adapters/identity/system-credential-issuance-authority.adapter"
import { SYSTEM_AUDIT_ACTIONS } from "@/contexts/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import { zAccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import type { PasswordResetTokenHash } from "@/contexts/system/identity/domain/schemas/auth/password-reset-token-hash.schema"
import { StableSystemAuditJsonValue } from "@/contexts/system/audit/domain/values/audit/stable-system-audit-json.value"
import { zIdentityId } from "@/contexts/system/identity/domain/schemas/identity/identity-id.schema"
import { identitySubjectSchema } from "@/contexts/system/identity/domain/schemas/identity/identity-subject.schema"
import type { SystemD1Context } from "@/lib/database/execution-context"

export type PendingSystemPasswordIdentityResult =
  | Readonly<{ identityId: string; challengeId: string }>
  | "account_not_found"
  | "duplicate"
  | "authority_forbidden"
  | Error
type Context = SystemD1Context

/** 未設定password Identity・仮credential・設定challenge・監査を一つのSystem transactionで作る。 */
export class CreatePendingSystemPasswordIdentityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createPendingSystemPasswordIdentity(
    input: Readonly<{
      actorAccountId: string
      accountId: string
      email: string
      pendingPasswordHash: string
      tokenHash: PasswordResetTokenHash
      now: Date
      expiresAt: Date
      metadataJson: string | null
    }>,
  ): Promise<PendingSystemPasswordIdentityResult> {
    const actorAccountId = zAccountId.safeParse(input.actorAccountId)
    const accountId = zAccountId.safeParse(input.accountId)
    const subject = identitySubjectSchema.safeParse(input.email)
    const identityId = zIdentityId.safeParse(crypto.randomUUID())
    const challengeId = crypto.randomUUID()
    const now = input.now.getTime()
    const expiresAt = input.expiresAt.getTime()
    if (
      !actorAccountId.success ||
      !accountId.success ||
      !subject.success ||
      !identityId.success ||
      input.pendingPasswordHash.length < 20 ||
      !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= now
    ) {
      return new Error("pending System password Identity input is invalid")
    }

    try {
      const database = this.c.env.DB
      const accountExists = await database
        .prepare("SELECT 1 AS found FROM system_accounts WHERE id = ?1 AND status = 'active'")
        .bind(accountId.data)
        .first<number>("found")
      if (accountExists === null) return "account_not_found"

      const afterJson = StableSystemAuditJsonValue.create({
        account_id: accountId.data,
        email: subject.data,
        provider: "password",
        state: "pending",
      })
      if (afterJson instanceof Error) return afterJson
      const identityAudit = createAuditEvent({
        actorAccountId: actorAccountId.data,
        action: SYSTEM_AUDIT_ACTIONS.systemIdentityCreated,
        targetType: "system:identity",
        targetId: identityId.data,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: afterJson?.toString() ?? null,
        metadataJson: input.metadataJson,
        occurredAt: input.now,
      })
      const challengeAudit = createAuditEvent({
        actorAccountId: actorAccountId.data,
        action: SYSTEM_AUDIT_ACTIONS.authPasswordSetupRequested,
        targetType: "system:identity",
        targetId: identityId.data,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: input.metadataJson,
        occurredAt: input.now,
      })
      if (identityAudit instanceof Error) return identityAudit
      if (challengeAudit instanceof Error) return challengeAudit
      const auditRepository = openAuditWriter(this.c)
      const authorityGuard = new SystemCredentialIssuanceAuthorityAdapter(database)
        .prepare({
          actorAccountId: actorAccountId.data,
          accountId: accountId.data,
          now: input.now,
          allowSelf: true,
        })
        .toSQL()
      const statements = [
        database.prepare(authorityGuard.sql).bind(...authorityGuard.params),
        database
          .prepare(
            `INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           VALUES (?1, ?2, 'password', ?3, ?4, NULL, NULL)`,
          )
          .bind(identityId.data, accountId.data, subject.data, now),
        database
          .prepare(
            `INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (?1, ?2, 0, NULL, ?3)`,
          )
          .bind(identityId.data, subject.data, now),
        database
          .prepare(
            `INSERT INTO system_password_credentials
             (identity_id, password_hash, changed_at, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?3, ?3)`,
          )
          .bind(identityId.data, input.pendingPasswordHash, now),
        database
          .prepare(
            `INSERT INTO system_password_reset_challenges
             (id, token_hash, account_id, identity_id, created_at, expires_at, used_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)`,
          )
          .bind(challengeId, input.tokenHash, accountId.data, identityId.data, now, expiresAt),
        database
          .prepare(
            // 設定待ちの追加は既存の認証情報に影響しないため、セッションの世代を進めない。
            `UPDATE system_accounts
           SET updated_at = max(updated_at, ?2)
           WHERE id = ?1 AND status = 'active'`,
          )
          .bind(accountId.data, now),
        database.prepare("SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END"),
        ...auditRepository.prepareAppend(identityAudit),
        ...auditRepository.prepareAppend(challengeAudit),
        database
          .prepare(
            `SELECT CASE WHEN
             EXISTS (SELECT 1 FROM system_identity_bindings WHERE id = ?1 AND activated_at IS NULL)
             AND EXISTS (SELECT 1 FROM system_password_credentials WHERE identity_id = ?1)
             AND EXISTS (
               SELECT 1 FROM system_password_reset_challenges
               WHERE id = ?2 AND identity_id = ?1 AND used_at IS NULL
             )
           THEN 1 ELSE json_extract('', '$') END`,
          )
          .bind(identityId.data, challengeId),
      ]
      const results = await database.batch(statements)
      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("pending System password Identity batch did not succeed")
      }

      return Object.freeze({ identityId: identityId.data, challengeId })
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "authority_forbidden"
      }
      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "duplicate"
      }

      return caught instanceof Error
        ? caught
        : new Error("failed to create pending System password Identity")
    }
  }
}
