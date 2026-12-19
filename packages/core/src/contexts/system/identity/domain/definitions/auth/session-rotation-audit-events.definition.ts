import type { SystemAuditEventProps } from "@/contexts/system/audit/domain/definitions/audit-event.definition"

export type SessionRotationAuditEvents = Readonly<{
  rotated: SystemAuditEventProps
  reused: SystemAuditEventProps
  invalid: SystemAuditEventProps
}>
