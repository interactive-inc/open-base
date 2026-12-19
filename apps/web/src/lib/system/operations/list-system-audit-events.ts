import type { PreparedSystemAuditDisclosure } from "@/contexts/system/audit/interface/ports/audit-disclosure"
import { SystemAuditEventQueryAdapter } from "@/contexts/system/audit/infrastructure/adapters/audit/system-audit-event-query.adapter"
import type { SQL } from "drizzle-orm"

/** 開示条件と追加の製品フィルターを適用して監査イベントを読む。 */
export function listSystemAuditEvents(
  database: D1Database,
  query: Parameters<SystemAuditEventQueryAdapter["list"]>[0],
  disclosure: PreparedSystemAuditDisclosure,
  additionalCondition?: SQL,
) {
  return new SystemAuditEventQueryAdapter({ env: { DB: database } }).list(
    query,
    disclosure,
    additionalCondition,
  )
}
