import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { type SystemAuditEventInput } from "@open-base/core/system/audit/lib/events/audit-event"

/** 所有contextの識別子型を保ったまま変更不能な監査事実を作る。 */
export function createSystemAuditEvent<ActorId extends string>(
  input: SystemAuditEventInput<ActorId>,
) {
  return createAuditEvent(crypto.randomUUID(), input)
}
