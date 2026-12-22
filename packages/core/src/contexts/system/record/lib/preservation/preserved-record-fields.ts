import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"

/** 監査と保存に使う確定済みの項目だけを元の順序で取り出す。 */
export function preservedRecordFields(value: PreservedRecordEntity) {
  return Object.freeze({
    id: value.id,
    source: value.source.fields(),
    attachmentId: value.attachmentId,
    attachmentDigest: value.attachmentDigest,
    preservationId: value.preservationId,
    disclosurePolicyId: value.disclosurePolicyId,
    disclosurePolicyRevision: value.disclosurePolicyRevision,
    sourceAuthorizationRef: value.sourceAuthorizationRef,
    actorAccountId: value.actorAccountId,
    finalizedAt: value.finalizedAt,
    reason: value.reason,
    auditEventId: value.auditEventId,
  })
}
