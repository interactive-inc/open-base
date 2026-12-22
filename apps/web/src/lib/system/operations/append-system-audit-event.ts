import { createContext } from "@open-base/core/lib/database/execution-context"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"

/** System監査イベントを前後の照合文と同じD1 batchで追記する。 */
export function appendSystemAuditEvent(
  input: Readonly<{
    database: D1Database
    event: SystemAuditEventProps
    assertions?: ReadonlyArray<D1PreparedStatement>
    completionAssertions?: ReadonlyArray<D1PreparedStatement>
  }>,
): Promise<void | Error> {
  return new SystemAuditEventRepository(createContext(input.database)).append(
    input.event,
    input.assertions ?? [],
    input.completionAssertions ?? [],
  )
}
