import { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/audit/system-audit-disclosure.value"

export type PreparedSystemAuditDisclosure = Readonly<{
  value: SystemAuditDisclosureValue
  assertions: ReadonlyArray<D1PreparedStatement>
}>
