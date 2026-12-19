import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { DisclosePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-persistence.adapter"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/configuration/system-context"
import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import { preservedRecordDisclosureCommandSchema } from "@open-base/core/system/record/domain/schemas/records/preserved-record-disclosure-command.schema"

type Context = SystemDatabaseContext &
  SystemAttachmentStorageContext &
  Readonly<{
    accountId: string
    now: () => Date
    persistence: DisclosePreservedRecordPersistenceAdapter
  }>

/** 最新の開示設定を検査し、監査保存後に保全された原文を返す。 */
export class DisclosePreservedRecordContent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(input: unknown) {
    const command = preservedRecordDisclosureCommandSchema.safeParse(input)
    if (!command.success) return new Error("invalid record disclosure request")
    const record = await this.c.persistence.findRecord(command.data.recordId)
    if (record instanceof Error) return record
    if (record === null) return new PreservedRecordDisclosureDeniedError()
    const policy = await this.c.persistence.findPolicy(record.snapshot.disclosurePolicyId)
    if (policy instanceof Error) return policy
    if (policy === null) return new PreservedRecordDisclosureDeniedError()
    const request = { ...command.data, accountId: this.c.accountId, at: this.c.now() }
    if (!policy.permits(request)) return new PreservedRecordDisclosureDeniedError()
    const verified = await new VerifyPreservedRecordContentAdapter(this.c).execute(record, "linked")
    if (verified instanceof Error) return verified
    const at = this.c.now()
    if (!policy.permits({ ...request, at })) return new PreservedRecordDisclosureDeniedError()
    const audit = createAuditEvent({
      actorAccountId: this.c.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordDisclosed,
      targetType: "system:preserved-record",
      targetId: record.snapshot.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        policyId: policy.snapshot.id,
        revision: policy.snapshot.revision,
        action: command.data.action,
        purpose: command.data.purpose,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({ contentDigest: record.source.props.contentDigest }),
      occurredAt: at,
    })
    if (audit instanceof Error) return audit
    const guards = this.c.persistence.prepareGuards({
      policy,
      request: { ...request, at },
      attachment: verified.attachment,
      at,
    })
    if (guards instanceof Error) return guards
    const written = await this.c.persistence.write({
      policy,
      request: { ...request, at },
      attachment: verified.attachment,
      audit,
      at,
    })
    if (written instanceof Error) return written
    return Object.freeze({
      assertions: guards,
      recordId: record.snapshot.id,
      source: record.source.props,
      content: verified.payload.content.toBytes(),
    })
  }
}
