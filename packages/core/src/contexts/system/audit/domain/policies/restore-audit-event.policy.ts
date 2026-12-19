import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import type {
  SystemAuditIdentifier,
  SystemAuditEventProps,
} from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"

/** 検証済みの監査事実だけを呼び出し側へ渡す。 */
export function restoreAuditEvent<Actor extends SystemAuditIdentifier>(
  input: SystemAuditEventProps<Actor>,
): SystemAuditEventProps<Actor> | InvalidSystemAuditEventError {
  const event = SystemAuditEventEntity.restore(input)
  return event instanceof Error ? event : event.snapshot()
}
