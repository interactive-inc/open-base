import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SystemCredentialIssuanceAuthorityAdapter } from "@open-base/core/system/identity/infrastructure/adapters/identity/system-credential-issuance-authority.adapter"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import { zAccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { PasswordResetTokenHash } from "@open-base/core/system/identity/domain/schemas/auth/password-reset-token-hash.schema"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { zIdentityId } from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import { identitySubjectSchema } from "@open-base/core/system/identity/domain/schemas/identity/identity-subject.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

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
      const accountExists = await toD1Statement(
        database,
        sql`SELECT 1 AS found FROM system_accounts WHERE id = ${accountId.data} AND status = 'active'`,
      ).first<number>("found")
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
      const authorityGuard = new SystemCredentialIssuanceAuthorityAdapter(database).prepare({
        actorAccountId: actorAccountId.data,
        accountId: accountId.data,
        now: input.now,
        allowSelf: true,
      })
      const statements = [
        toD1Statement(database, authorityGuard),
        toD1Statement(
          database,
          sql`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           VALUES (${identityId.data}, ${accountId.data}, 'password', ${subject.data}, ${now}, NULL, NULL)`,
        ),
        toD1Statement(
          database,
          sql`INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (${identityId.data}, ${subject.data}, 0, NULL, ${now})`,
        ),
        toD1Statement(
          database,
          sql`INSERT INTO system_password_credentials
             (identity_id, password_hash, changed_at, created_at, updated_at)
           VALUES (${identityId.data}, ${input.pendingPasswordHash}, ${now}, ${now}, ${now})`,
        ),
        toD1Statement(
          database,
          sql`INSERT INTO system_password_reset_challenges
             (id, token_hash, account_id, identity_id, created_at, expires_at, used_at)
           VALUES (${challengeId}, ${input.tokenHash}, ${accountId.data}, ${identityId.data}, ${now}, ${expiresAt}, NULL)`,
        ),
        toD1Statement(
          database,
          sql`UPDATE system_accounts
           SET updated_at = max(updated_at, ${now})
           WHERE id = ${accountId.data} AND status = 'active'`,
        ),
        toD1Statement(
          database,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END`,
        ),
        ...auditRepository.prepareAppend(identityAudit),
        ...auditRepository.prepareAppend(challengeAudit),
        toD1Statement(
          database,
          sql`SELECT CASE WHEN
             EXISTS (SELECT 1 FROM system_identity_bindings WHERE id = ${identityId.data} AND activated_at IS NULL)
             AND EXISTS (SELECT 1 FROM system_password_credentials WHERE identity_id = ${identityId.data})
             AND EXISTS (
               SELECT 1 FROM system_password_reset_challenges
               WHERE id = ${challengeId} AND identity_id = ${identityId.data} AND used_at IS NULL
             )
           THEN 1 ELSE json_extract('', '$') END`,
        ),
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
