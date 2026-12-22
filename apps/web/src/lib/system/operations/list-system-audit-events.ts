import { createContext } from "@open-base/core/lib/database/execution-context"
import type { PreparedSystemAuditDisclosure } from "@open-base/core/system/audit/interface/ports/audit-disclosure"
import { SystemAuditEventQueryAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-event-query.adapter"
import type { SQL } from "drizzle-orm"

/** 開示条件と追加の製品フィルターを適用して監査イベントを読む。 */
export function listSystemAuditEvents(
  database: D1Database,
  query: Parameters<SystemAuditEventQueryAdapter["list"]>[0],
  disclosure: PreparedSystemAuditDisclosure,
  additionalCondition?: SQL,
) {
  return new SystemAuditEventQueryAdapter(createContext(database)).list(
    query,
    disclosure,
    additionalCondition,
  )
}
