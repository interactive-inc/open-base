import type { RecordRetirementVerificationReceiptEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-receipt.entity"

/** 監査と保存に使う確定済みの項目だけを元の順序で取り出す。 */
export function verificationReceiptFields(value: RecordRetirementVerificationReceiptEntity) {
  return Object.freeze({
    id: value.id,
    planId: value.planId,
    planDigest: value.planDigest,
    ordinal: value.ordinal,
    coveragePageId: value.coveragePageId,
    coveragePageDigest: value.coveragePageDigest,
    previousReceiptDigest: value.previousReceiptDigest,
    storageKeys: value.storageKeys,
    actorAccountId: value.actorAccountId,
    checkedAt: value.checkedAt,
    auditEventId: value.auditEventId,
  })
}
