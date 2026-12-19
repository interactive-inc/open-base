import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { type SystemAuditEventInput } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"

/** 所有contextの識別子型を保ったまま変更不能な監査事実を作る。 */
export function createSystemAuditEvent<ActorId extends string>(
  input: SystemAuditEventInput<ActorId>,
) {
  return createAuditEvent(input)
}
