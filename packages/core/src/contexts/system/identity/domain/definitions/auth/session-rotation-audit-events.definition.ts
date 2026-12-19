import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"

export type SessionRotationAuditEvents = Readonly<{
  rotated: SystemAuditEventProps
  reused: SystemAuditEventProps
  invalid: SystemAuditEventProps
}>
