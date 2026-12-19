import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { SystemSessionAuditContext } from "@open-base/core/system/audit/domain/definitions/audit/system-session-audit-context.definition"
import type { SessionRotationAuditEvents } from "@open-base/core/system/identity/domain/definitions/auth/session-rotation-audit-events.definition"
import type { SessionRotationValue } from "@open-base/core/system/identity/domain/values/auth/session-rotation.value"
import { createSessionAudit } from "@open-base/core/system/identity/domain/policies/create-session-audit.policy"

export function createSessionRotationAudits(
  rotation: SessionRotationValue,
  context: SystemSessionAuditContext,
): SessionRotationAuditEvents | Error {
  const occurredAt = rotation.previous.rotatedAt
  if (occurredAt === null) return new Error("System Session rotation time is missing")

  const rotated = createSessionAudit({
    actorAccountId: rotation.previous.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
    targetId: rotation.previous.id,
    outcome: "succeeded",
    reasonCode: null,
    occurredAt,
    context,
  })
  if (rotated instanceof Error) return rotated

  const reused = createSessionAudit({
    actorAccountId: rotation.previous.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
    targetId: rotation.previous.id,
    outcome: "denied",
    reasonCode: "refresh_token_reused",
    occurredAt,
    context,
  })
  if (reused instanceof Error) return reused

  const invalid = createSessionAudit({
    actorAccountId: rotation.previous.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authSessionRotate,
    targetId: rotation.previous.id,
    outcome: "denied",
    reasonCode: "session_invalid",
    occurredAt,
    context,
  })
  if (invalid instanceof Error) return invalid

  return Object.freeze({ rotated, reused, invalid })
}
