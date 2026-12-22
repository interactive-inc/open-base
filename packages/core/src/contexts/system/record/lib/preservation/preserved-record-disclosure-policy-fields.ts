import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

/** 監査と永続化で照合する項目を保存順に固定する。 */
export function disclosurePolicyFields(value: PreservedRecordDisclosurePolicyEntity) {
  return Object.freeze({
    id: value.id,
    revision: value.revision,
    recordId: value.recordId,
    status: value.status,
    publishedAt: value.publishedAt,
    actorAccountId: value.actorAccountId,
    reason: value.reason,
    auditEventId: value.auditEventId,
    grants: value.grants,
  })
}
