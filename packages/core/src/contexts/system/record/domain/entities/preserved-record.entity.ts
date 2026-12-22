import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import type { z } from "zod"
import { preservedRecordSnapshotSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"

type Props = Omit<z.output<typeof preservedRecordSnapshotSchema>, "source"> &
  Readonly<{ source: PreservedRecordSourceValue }>

/** 原記録と本文の保持・開示設定・確定根拠の対応を固定する。 */
export class PreservedRecordEntity {
  readonly id
  readonly attachmentId
  readonly attachmentDigest
  readonly preservationId
  readonly disclosurePolicyId
  readonly disclosurePolicyRevision
  readonly sourceAuthorizationRef
  readonly actorAccountId
  readonly finalizedAt
  readonly reason
  readonly auditEventId

  readonly source

  private constructor(props: Props) {
    this.source = props.source
    this.id = props.id
    this.attachmentId = props.attachmentId
    this.attachmentDigest = props.attachmentDigest
    this.preservationId = props.preservationId
    this.disclosurePolicyId = props.disclosurePolicyId
    this.disclosurePolicyRevision = props.disclosurePolicyRevision
    this.sourceAuthorizationRef = Object.freeze({ ...props.sourceAuthorizationRef })
    this.actorAccountId = props.actorAccountId
    this.finalizedAt = props.finalizedAt
    this.reason = props.reason
    this.auditEventId = props.auditEventId
    Object.freeze(this)
  }

  static create(input: unknown): PreservedRecordEntity | Error {
    const parsed = preservedRecordSnapshotSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const source = PreservedRecordSourceValue.create(parsed.data.source)

    if (source instanceof Error) {
      return source
    }

    if (Date.parse(source.capturedAt) > Date.parse(parsed.data.finalizedAt)) {
      return new Error("record cannot be finalized before capture")
    }

    return new PreservedRecordEntity({ ...parsed.data, source })
  }

  matchesPreservation(preservation: AttachmentPreservationSnapshot): boolean {
    const held = preservation

    return (
      held.id === this.preservationId &&
      held.attachmentId === this.attachmentId &&
      held.sha256 === this.attachmentDigest &&
      held.actorAccountId === this.actorAccountId &&
      held.createdAt === this.finalizedAt &&
      held.release === null &&
      (held.kind === "hold" ||
        (held.retainUntil !== null && Date.parse(held.retainUntil) > Date.parse(this.finalizedAt)))
    )
  }
}
