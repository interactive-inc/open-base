import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { prepareLinkRecordAttachment } from "@open-base/core/database/statements/system/attachment/record-attachment"
import {
  type AttachmentPreservationSnapshot,
  restoreAttachmentPreservationSnapshot,
} from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import type { AttachmentProof } from "@open-base/core/system/attachment/domain/values/attachments/attachment-proof.value"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 保全済み本文を確定記録へ結び、監査と同じtransactionに保存する。 */
export class PreservedRecordRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      prepareFinalize: this.prepareFinalize.bind(this, options),
      findMatchingFinalization: this.findMatchingFinalization.bind(this, options),
      findMatchingProposal: this.findMatchingProposal.bind(this, options),
      find: this.find.bind(this, options),
    })
  }

  prepareFinalize(
    options: OperationOptions,
    entity: PreservedRecordEntity,
    audit: SystemAuditEventProps,
    verifiedAttachment: AttachmentProof,
  ): ReadonlyArray<D1PreparedStatement> {
    const value = preservedRecordFields(entity)
    const db = this.c.env.DB

    return [
      ...options.assertions,
      toD1Statement(
        db,
        prepareLinkRecordAttachment({
          linkedAt: Date.parse(value.finalizedAt),
          attachmentId: value.attachmentId,
          ownerAccountId: value.actorAccountId,
          plaintextSha256: value.attachmentDigest,
          verified: {
            id: verifiedAttachment.id,
            ownerAccountId: verifiedAttachment.ownerAccountId,
            objectKey: verifiedAttachment.objectKey,
            fileName: verifiedAttachment.fileName,
            contentType: verifiedAttachment.contentType,
            byteSize: verifiedAttachment.byteSize,
            plaintextSha256: verifiedAttachment.plaintextSha256,
            wrappedDek: verifiedAttachment.wrappedDek,
            wrappedDekIv: verifiedAttachment.wrappedDekIv,
            contentIv: verifiedAttachment.contentIv,
            kekVersion: verifiedAttachment.kekVersion,
            createdAt: verifiedAttachment.createdAt.getTime(),
            status: verifiedAttachment.status,
          },
        }),
      ),
      abortWhenPreviousStatementChangedNoRows(db),
      ...new SystemAuditWriter(this.c).prepareAppend(audit),
      toD1Statement(
        db,
        sql`INSERT INTO system_preserved_records
        (id, attachment_id, preservation_id, disclosure_policy_id, disclosure_policy_revision, audit_event_id, snapshot_json)
        VALUES (${value.id}, ${value.attachmentId}, ${value.preservationId}, ${value.disclosurePolicyId}, ${value.disclosurePolicyRevision}, ${value.auditEventId}, ${JSON.stringify(value)})`,
      ),
      abortWhenPreviousStatementChangedNoRows(db),
    ]
  }

  async findMatchingFinalization(
    options: OperationOptions,
    record: PreservedRecordEntity,
    disclosure: PreservedRecordDisclosurePolicyEntity,
    preservation: AttachmentPreservationSnapshot,
  ): Promise<PreservedRecordEntity | null | Error> {
    const proposal = await RecordPreservationProposalValue.create({
      record,
      disclosure,
      preservation,
    })

    if (proposal instanceof Error) {
      return proposal
    }

    return this.findMatchingProposal(options, proposal)
  }

  /** 保存時のメタデータで承認内容を復元し、再送時刻による期間検査を避ける。 */
  async findMatchingProposal(
    options: OperationOptions,
    requestedProposal: RecordPreservationProposalValue,
  ): Promise<PreservedRecordEntity | null | Error> {
    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT r.snapshot_json,
        p.snapshot_json AS disclosure_json, a.after_json AS preservation_json
        FROM system_preserved_records r
        LEFT JOIN system_record_disclosure_policies p ON p.id = r.disclosure_policy_id AND p.revision = r.disclosure_policy_revision
        LEFT JOIN system_attachment_preservations h ON h.id = r.preservation_id
        LEFT JOIN system_audit_events a ON a.event_id = h.created_audit_event_id
        WHERE r.id = ${requestedProposal.recordId}`,
        ),
      ]

      const batch = await this.c.env.DB.batch<{
        snapshot_json: string
        disclosure_json: string | null
        preservation_json: string | null
      }>(statements)

      if (batch.length !== statements.length || batch.some((result) => !result.success)) {
        return new Error("record finalization lookup failed")
      }

      const row = batch.at(-1)?.results.at(0)

      if (!row) {
        return null
      }

      const storedRecord = PreservedRecordEntity.create(JSON.parse(row.snapshot_json))

      const storedDisclosure = PreservedRecordDisclosurePolicyEntity.create(
        JSON.parse(row.disclosure_json ?? "null"),
      )

      const storedPreservation = restoreAttachmentPreservationSnapshot(
        JSON.parse(row.preservation_json ?? "null"),
      )

      if (
        storedRecord instanceof Error ||
        storedDisclosure instanceof Error ||
        storedPreservation instanceof Error
      ) {
        return new Error("stored record finalization is invalid")
      }

      const storedProposal = await RecordPreservationProposalValue.create({
        record: storedRecord,
        disclosure: storedDisclosure,
        preservation: storedPreservation,
      })

      if (
        storedProposal instanceof Error ||
        !storedProposal.digest.equals(requestedProposal.digest)
      ) {
        return new Error("record finalization conflicts with existing receipt")
      }

      return storedRecord
    } catch (cause) {
      return new Error("record finalization lookup failed", { cause })
    }
  }

  async find(options: OperationOptions, id: string): Promise<PreservedRecordEntity | null | Error> {
    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM system_preserved_records WHERE id = ${id}`,
        ),
      ]

      const batch = await this.c.env.DB.batch<{ snapshot_json: string }>(statements)

      if (batch.length !== statements.length || batch.some((result) => !result.success)) {
        return new Error("preserved record read failed")
      }

      const row = batch.at(-1)?.results.at(0)

      if (!row) {
        return null
      }

      const entity = PreservedRecordEntity.create(JSON.parse(row.snapshot_json))

      return entity instanceof Error
        ? new Error("stored preserved record is invalid", { cause: entity })
        : entity
    } catch (cause) {
      return new Error("preserved record read failed", { cause })
    }
  }
}
