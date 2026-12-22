import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"

export type SessionRotationAuditEvents = Readonly<{
  rotated: SystemAuditEventProps
  reused: SystemAuditEventProps
  invalid: SystemAuditEventProps
}>
