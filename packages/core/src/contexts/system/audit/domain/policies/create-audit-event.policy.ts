import { InvalidSystemAuditEventError } from "@open-base/core/system/audit/domain/errors"
import type {
  SystemAuditIdentifier,
  SystemAuditEventInput,
  SystemAuditEventProps,
} from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"

/** 検証済みの監査事実だけを呼び出し側へ渡す。 */
export function createAuditEvent<Actor extends SystemAuditIdentifier>(
  input: SystemAuditEventInput<Actor>,
): SystemAuditEventProps<Actor> | InvalidSystemAuditEventError {
  const event = SystemAuditEventEntity.create(input)
  return event instanceof Error ? event : event.snapshot()
}
