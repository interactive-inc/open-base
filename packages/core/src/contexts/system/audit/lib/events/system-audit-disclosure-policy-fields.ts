import type { SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"

/** 監査と永続化で照合する項目を保存順に固定する。 */
export function auditDisclosurePolicyFields(value: SystemAuditDisclosurePolicyEntity) {
  return Object.freeze({
    expiresAt: value.expiresAt,
    reason: value.reason,
    commandId: value.commandId,
    actorAccountId: value.actorAccountId,
    scope: value.scope,
    enabled: value.enabled,
    allowedFields: value.allowedFields,
    allowedTargetTypes: value.allowedTargetTypes,
    allowedPurposes: value.allowedPurposes,
    revision: value.revision,
    recordedAt: value.recordedAt,
    auditEventId: value.auditEventId,
  })
}
