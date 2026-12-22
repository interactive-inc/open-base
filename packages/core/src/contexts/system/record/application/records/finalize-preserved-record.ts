import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preservation/preserved-record-disclosure-policy-fields"
import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import type { PreservedRecordPayloadValue } from "@open-base/core/system/record/domain/values/records/preserved-record-payload.value"
import type { AttachmentStatus } from "@open-base/core/system/attachment/lib/attachments/attachment-status"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { type PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

type OperationOptions = SystemAttachmentStorageContext

type Deps = SystemAttachmentStorageContext &
  Readonly<{
    verifier: Readonly<{
      execute: (
        props: Readonly<{
          options: OperationOptions
          record: PreservedRecordEntity
          expectedStatus: "pending" | "linked"
        }>,
      ) => Promise<
        | Error
        | Readonly<{
            attachment: {
              id: string
              status: "pending" | "erased" | "uploading" | "linked"
              createdAt: Date
              erasedAt: Date | null
              ownerAccountId: string
              objectKey: string
              contentType: string
              byteSize: number
              fileName: string
              plaintextSha256: string
              wrappedDek: string | null
              wrappedDekIv: string | null
              contentIv: string
              kekVersion: number
              linkedAt: Date | null
            }
            payload: PreservedRecordPayloadValue
          }>
      >
    }>
    persistence: Readonly<{
      find: (
        command: Readonly<{
          record: PreservedRecordEntity
          disclosure: PreservedRecordDisclosurePolicyEntity
          preservation: AttachmentPreservationSnapshot
        }>,
      ) => Promise<Error | PreservedRecordEntity | null>
      authorize: () => Promise<void | Error>
      executeAuthorized: (
        input: Readonly<{
          command: Readonly<{
            record: PreservedRecordEntity
            disclosure: PreservedRecordDisclosurePolicyEntity
            preservation: AttachmentPreservationSnapshot
          }>
          recordAudit: SystemAuditEventProps
          policyAudit: SystemAuditEventProps
          holdAudit: SystemAuditEventProps
          attachment: Readonly<{
            id: string
            ownerAccountId: string
            objectKey: string
            contentType: string
            byteSize: number
            fileName: string
            plaintextSha256: string
            wrappedDek: string | null
            wrappedDekIv: string | null
            contentIv: string
            kekVersion: number
            createdAt: Date
            linkedAt: Date | null
            status: AttachmentStatus
            erasedAt: Date | null
          }>
        }>,
      ) => Promise<true | Error>
    }>
  }>
type Props = Readonly<{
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

    const existing = await this.deps.persistence.find(props)

    if (existing !== null) {
      return existing
    }

    const verified = await this.deps.verifier.execute({
      options: this.deps,
      record: props.record,
      expectedStatus: "pending",
    })

    if (verified instanceof Error) {
      const raced = await this.deps.persistence.find(props)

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
      command: props,
      recordAudit,
      policyAudit,
      holdAudit,
      attachment: verified.attachment,
    })

    if (written instanceof Error) {
      return (await this.deps.persistence.find(props)) ?? written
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
