import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { openSystemCredentialIssuanceAuthority } from "@open-base/core/system/identity/interface/operations/open-system-credential-issuance-authority"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { IdentityProvider } from "@open-base/core/system/identity/domain/schemas/identity/identity-provider.schema"
import {
  zIdentityId,
  type IdentityId,
} from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import { identitySubjectSchema } from "@open-base/core/system/identity/domain/schemas/identity/identity-subject.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

export type PreparedSystemIdentityAttachment = Readonly<{
  identityId: IdentityId
  statements: ReadonlyArray<D1PreparedStatement>
}>
type Context = SystemD1Context

/** 既存Accountへのmachine-managed Identity追加を監査込みで準備する。 */
export class SystemIdentityAttachmentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 対象Accountへの追加を操作主体に許すかを返す。評価できない場合はErrorを返す。 */
  async canAttach(input: {
    accountId: AccountId
    actorAccountId: AccountId
    now: Date
  }): Promise<boolean | Error> {
    if (!Number.isSafeInteger(input.now.getTime())) return false
    try {
      return await openSystemCredentialIssuanceAuthority(this.c.env.DB).canIssue({
        ...input,
        allowSelf: false,
      })
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to evaluate System Identity attachment authority")
    }
  }

  prepare(input: {
    accountId: AccountId
    actorAccountId: AccountId
    provider: IdentityProvider
    subject: string
    email: string
    now: Date
  }): PreparedSystemIdentityAttachment | Error {
    const identityId = zIdentityId.safeParse(crypto.randomUUID())
    const subject = identitySubjectSchema.safeParse(input.subject)
    if (!identityId.success || !subject.success || !Number.isSafeInteger(input.now.getTime())) {
      return new Error("invalid System Identity attachment")
    }
    const afterJson = StableSystemAuditJsonValue.create({
      account_id: input.accountId,
      provider: input.provider,
    })
    if (afterJson instanceof Error) return afterJson
    const auditEvent = createAuditEvent({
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
    if (auditEvent instanceof Error) return auditEvent
    const database = this.c.env.DB
    const authorityGuard = openSystemCredentialIssuanceAuthority(database).prepare({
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
      ...openAuditWriter(this.c).prepareAppend(auditEvent),
    ]

    return Object.freeze({ identityId: identityId.data, statements: Object.freeze(statements) })
  }
}
