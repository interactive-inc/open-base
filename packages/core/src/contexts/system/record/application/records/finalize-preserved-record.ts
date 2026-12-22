import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preservation/preserved-record-disclosure-policy-fields"
import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import { omitKeys } from "@open-base/core/lib/utils"
import type { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import type { OpenAuthorizedFinalization } from "@open-base/core/system/record/interface/operations/open-authorized-finalization"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { type PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

type Deps = Readonly<{
  verifier: VerifyPreservedRecordContentAdapter
  persistence: OpenAuthorizedFinalization
}>

type Props = Readonly<{
  /** 配備の保存先と鍵。 */
  storage: SystemAttachmentStorageContext
  record: PreservedRecordEntity
  disclosure: PreservedRecordDisclosurePolicyEntity
  preservation: AttachmentPreservationSnapshot
}>

/** 原記録の本文を検証し、保全・開示設定・確定記録を監査とともに保存する。 */
export class FinalizePreservedRecord {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<PreservedRecordEntity | Error> {
    const record = preservedRecordFields(props.record)
    const policy = disclosurePolicyFields(props.disclosure)

    if (
      !props.record.matchesPreservation(props.preservation) ||
      policy.id !== record.disclosurePolicyId ||
      policy.recordId !== record.id ||
      policy.revision !== record.disclosurePolicyRevision ||
      policy.status !== "active" ||
      policy.actorAccountId !== record.actorAccountId ||
      Date.parse(policy.publishedAt) > Date.parse(record.finalizedAt)
    ) {
      return new Error("record preservation or disclosure does not match finalization")
    }

    const authorized = await this.deps.persistence.authorize()

    if (authorized instanceof Error) {
      return authorized
    }

    const command = omitKeys(props, ["storage"])
    const existing = await this.deps.persistence.find(command)

    if (existing !== null) {
      return existing
    }

    const verified = await this.deps.verifier.execute({
      options: props.storage,
      record: props.record,
      expectedStatus: "pending",
    })

    if (verified instanceof Error) {
      const raced = await this.deps.persistence.find(command)

      return raced ?? verified
    }

    const recordAudit = this.audit({
      snapshot: record,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordPreserved,
      targetType: "system:preserved-record",
      at: record.finalizedAt,
    })

    if (recordAudit instanceof Error) {
      return recordAudit
    }

    const policyAudit = this.audit({
      snapshot: policy,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordDisclosurePolicyPublished,
      targetType: "system:record-disclosure-policy",
      at: policy.publishedAt,
    })

    if (policyAudit instanceof Error) {
      return policyAudit
    }

    const holdAudit = props.preservation.audit(null)

    if (holdAudit instanceof Error) {
      return holdAudit
    }

    const written = await this.deps.persistence.executeAuthorized({
      command,
      recordAudit,
      policyAudit,
      holdAudit,
      attachment: verified.attachment,
    })

    if (written instanceof Error) {
      return (await this.deps.persistence.find(command)) ?? written
    }

    return props.record
  }

  private audit(
    input: Readonly<{
      snapshot: { id: string; actorAccountId: string; auditEventId: string }
      action: string
      targetType: string
      at: string
    }>,
  ): SystemAuditEventProps | Error {
    return restoreAuditEvent({
      eventId: input.snapshot.auditEventId,
      actorAccountId: input.snapshot.actorAccountId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.snapshot.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: JSON.stringify(input.snapshot),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(input.at),
    })
  }
}
