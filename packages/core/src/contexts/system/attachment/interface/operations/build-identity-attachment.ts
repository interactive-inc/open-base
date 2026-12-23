import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { AuthorizeCredentialIssuance } from "@open-base/core/system/identity/interface/queries/authorize-credential-issuance"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { IdentityProvider } from "@open-base/core/system/identity/lib/authentication/identity-provider"
import {
  type IdentityId,
  zIdentityId,
} from "@open-base/core/system/identity/lib/authentication/identity-id"
import { identitySubjectSchema } from "@open-base/core/system/identity/lib/authentication/identity-subject"

type IdentityAttachmentBatch = Readonly<{
  identityId: IdentityId
  statements: ReadonlyArray<D1PreparedStatement>
}>

/** 既存Accountへのmachine-managed Identity追加を監査込みで準備する。 */
export class BuildIdentityAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  statements(input: {
    accountId: AccountId
    actorAccountId: AccountId
    provider: IdentityProvider
    subject: string
    email: string
    now: Date
  }): IdentityAttachmentBatch | Error {
    const identityId = zIdentityId.safeParse(this.c.var.uuid())
    const subject = identitySubjectSchema.safeParse(input.subject)

    if (!identityId.success || !subject.success || !Number.isSafeInteger(input.now.getTime())) {
      return new Error("invalid System Identity attachment")
    }

    const afterJson = StableSystemAuditJsonValue.create({
      account_id: input.accountId,
      provider: input.provider,
    })

    if (afterJson instanceof Error) {
      return afterJson
    }

    const auditEvent = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: input.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemIdentityAttached,
      targetType: "system:identity",
      targetId: identityId.data,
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

    const authorityGuard = new AuthorizeCredentialIssuance(this.c).prepare({
      ...input,
      allowSelf: false,
    })

    const statements = [
      // 事前判定の後に権限が変わっても、同じ変更単位の中で再検査して昇格を拒否する。
      toD1Statement(database, authorityGuard),
      toD1Statement(
        database,
        accountChanges.attachIdentity({
          id: identityId.data,
          accountId: input.accountId,
          provider: input.provider,
          subject: subject.data,
          at: input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      toD1Statement(
        database,
        accountChanges.attachIdentityProfile({
          identityId: identityId.data,
          email: input.email,
          updatedAt: input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        accountChanges.incrementTokenVersion({
          accountId: input.accountId,
          at: input.now.getTime(),
        }),
      ),
      toD1Statement(
        database,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
      ...new SystemAuditWriter(this.c).prepareAppend(auditEvent),
    ]

    return Object.freeze({ identityId: identityId.data, statements: Object.freeze(statements) })
  }
}
