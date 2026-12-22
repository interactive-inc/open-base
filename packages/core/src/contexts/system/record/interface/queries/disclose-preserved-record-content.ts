import type { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import { omitKeys } from "@open-base/core/lib/utils"
import type { DisclosePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-persistence.adapter"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"

type Props = Readonly<{
  accountId: string
  recordId: string
  action: "read" | "export"
  purpose: string
}>

/** 最新の開示設定を検査し、監査保存後に保全された原文を返す。 */
export class DisclosePreservedRecordContent {
  constructor(
    private readonly c: Context,
    private readonly persistence: ReturnType<
      DisclosePreservedRecordPersistenceAdapter["withAuthorization"]
    >,
    private readonly verifier: VerifyPreservedRecordContentAdapter,
    private readonly storage: SystemAttachmentStorageContext["env"],
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = PreservedRecordDisclosurePolicyEntity.prepareDisclosure(
      omitKeys(props, ["accountId"]),
      props.accountId,
    )

    if (command instanceof Error) {
      return command
    }

    const record = await this.persistence.findRecord(command.recordId)

    if (record instanceof Error) {
      return record
    }

    if (record === null) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const policy = await this.persistence.findPolicy(record.disclosurePolicyId)

    if (policy instanceof Error) {
      return policy
    }

    if (policy === null) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const request = { ...command, at: this.c.var.now() }

    if (!policy.permits(request)) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const verified = await this.verifier.execute({
      options: { env: this.storage },
      record,
      expectedStatus: "linked",
    })

    if (verified instanceof Error) {
      return verified
    }

    const at = this.c.var.now()

    if (!policy.permits({ ...request, at })) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: props.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordDisclosed,
      targetType: "system:preserved-record",
      targetId: record.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        policyId: policy.id,
        revision: policy.revision,
        action: command.action,
        purpose: command.purpose,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({ contentDigest: record.source.contentDigest }),
      occurredAt: at,
    })

    if (audit instanceof Error) {
      return audit
    }

    const guards = this.persistence.prepareGuards({
      policy,
      request: { ...request, at },
      attachment: verified.attachment,
      at,
    })

    if (guards instanceof Error) {
      return guards
    }

    const written = await this.persistence.write({
      policy,
      request: { ...request, at },
      attachment: verified.attachment,
      audit,
      at,
    })

    if (written instanceof Error) {
      return written
    }

    return Object.freeze({
      assertions: guards,
      recordId: record.id,
      source: record.source.fields(),
      content: verified.payload.content.toBytes(),
    })
  }
}
