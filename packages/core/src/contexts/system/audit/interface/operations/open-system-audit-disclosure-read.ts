import { SystemAuditDisclosureReadAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-disclosure-read.adapter"

export type SystemAuditDisclosureReadPort = Pick<SystemAuditDisclosureReadAdapter, "prepare">

export function openSystemAuditDisclosureRead(
  ...args: ConstructorParameters<typeof SystemAuditDisclosureReadAdapter>
): SystemAuditDisclosureReadPort {
  const target = new SystemAuditDisclosureReadAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
