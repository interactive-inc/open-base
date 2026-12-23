import { preservedRecordFields } from "@open-base/core/system/record/lib/preserved-record-fields"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachment-preservation-snapshot"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/lib/record-preservation-input"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/preserved-record-source.value"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"

type Props = Readonly<{
  canonical: CanonicalSystemJsonValue
  digest: ProposalDigestValue
  recordId: string
  actorAccountId: string
}>

/** 承認対象の原記録・保持条件・開示先を固定し、実行時の監査IDや確定日時から分離する。 */
export class RecordPreservationProposalValue {
  readonly canonical
  readonly digest
  readonly recordId
  readonly actorAccountId

  private constructor(props: Props) {
    this.canonical = props.canonical
    this.digest = props.digest
    this.recordId = props.recordId
    this.actorAccountId = props.actorAccountId
    Object.freeze(this)
  }

  static async create(
    input: Readonly<{
      record: PreservedRecordEntity
      disclosure: PreservedRecordDisclosurePolicyEntity
      preservation: AttachmentPreservationSnapshot
    }>,
  ): Promise<RecordPreservationProposalValue | Error> {
    const record = preservedRecordFields(input.record)

    if (
      !input.record.matchesPreservation(input.preservation) ||
      input.disclosure.recordId !== record.id ||
      input.disclosure.id !== record.disclosurePolicyId ||
      input.disclosure.revision !== record.disclosurePolicyRevision ||
      input.disclosure.status !== "active" ||
      input.disclosure.actorAccountId !== record.actorAccountId ||
      Date.parse(input.disclosure.publishedAt) > Date.parse(record.finalizedAt)
    ) {
      return new Error("record preservation proposal references do not match")
    }

    return RecordPreservationProposalValue.restore({
      version: 1,
      operation: "system.record.preserve",
      recordId: record.id,
      source: record.source,
      actorAccountId: record.actorAccountId,
      reason: record.reason,
      attachmentId: record.attachmentId,
      attachmentDigest: record.attachmentDigest,
      sourceAuthorizationRef: record.sourceAuthorizationRef,
      preservation: {
        id: input.preservation.id,
        kind: input.preservation.kind,
        retainUntil: input.preservation.retainUntil,
        reason: input.preservation.reason,
      },
      disclosure: {
        id: input.disclosure.id,
        revision: input.disclosure.revision,
        reason: input.disclosure.reason,
        grants: input.disclosure.grants,
      },
    })
  }

  static async restore(input: unknown): Promise<RecordPreservationProposalValue | Error> {
    const parsed = recordPreservationIntentSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const source = PreservedRecordSourceValue.create(parsed.data.source)

    if (source instanceof Error) {
      return source
    }

    const retention = parsed.data.preservation

    if (
      (retention.kind === "hold" && retention.retainUntil !== null) ||
      (retention.kind === "retention" &&
        (retention.retainUntil === null ||
          Date.parse(retention.retainUntil) <= Date.parse(source.capturedAt)))
    ) {
      return new Error("invalid preservation intent period")
    }

    const canonical = CanonicalSystemJsonValue.create({ ...parsed.data, source: source.fields() })

    if (canonical instanceof Error) {
      return canonical
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest instanceof Error) {
      return digest
    }

    return new RecordPreservationProposalValue(
      Object.freeze({
        canonical,
        digest,
        recordId: parsed.data.recordId,
        actorAccountId: parsed.data.actorAccountId,
      }),
    )
  }
}
