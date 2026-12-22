import type { RecordSourceRetirementEntity } from "@open-base/core/system/record/domain/entities/record-source-retirement.entity"

/** 監査と永続化で照合する項目を保存順に固定する。 */
export function sourceRetirementFields(value: RecordSourceRetirementEntity) {
  return Object.freeze({
    id: value.id,
    freezeId: value.freezeId,
    planId: value.planId,
    planDigest: value.planDigest,
    terminalReceiptId: value.terminalReceiptId,
    terminalReceiptDigest: value.terminalReceiptDigest,
    proposalId: value.proposalId,
    proposalVersion: value.proposalVersion,
    proposalDigest: value.proposalDigest,
    caseId: value.caseId,
    executionAuthorizationId: value.executionAuthorizationId,
    actorAccountId: value.actorAccountId,
    finalizedAt: value.finalizedAt,
    auditEventId: value.auditEventId,
  })
}
