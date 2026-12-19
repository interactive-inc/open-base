import { SystemAuditEventQueryAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-event-query.adapter"

export type SystemAuditEventQueryPort = Pick<SystemAuditEventQueryAdapter, "list">

export function openSystemAuditEventQuery(
  ...args: ConstructorParameters<typeof SystemAuditEventQueryAdapter>
): SystemAuditEventQueryPort {
  const target = new SystemAuditEventQueryAdapter(...args)
  return Object.freeze({
    list: target.list.bind(target),
  })
}
