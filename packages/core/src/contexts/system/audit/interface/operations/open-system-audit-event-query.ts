import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditEventQueryAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-event-query.adapter"

export type SystemAuditEventQueryPort = Readonly<{
  readonly list: SystemAuditEventQueryAdapter["list"]
}>

export const OpenSystemAuditEventQuery: new (c: Context) => SystemAuditEventQueryPort =
  SystemAuditEventQueryAdapter
