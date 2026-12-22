import type { RecordRetirementVerificationPlanEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-plan.entity"

/** 監査と保存に使う確定済みの項目だけを元の順序で取り出す。 */
export function verificationPlanFields(value: RecordRetirementVerificationPlanEntity) {
  return Object.freeze({
    id: value.id,
    freezeId: value.freezeId,
    sourceNamespace: value.sourceNamespace,
    ownerContext: value.ownerContext,
    purpose: value.purpose,
    capability: value.capability,
    coverage: value.coverage,
    actorAccountId: value.actorAccountId,
    createdAt: value.createdAt,
    auditEventId: value.auditEventId,
  })
}
