import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"

export type AuditWriterPort = Pick<SystemAuditEventRepository, "append" | "prepareAppend">

export function openAuditWriter(
  ...args: ConstructorParameters<typeof SystemAuditEventRepository>
): AuditWriterPort {
  const target = new SystemAuditEventRepository(...args)
  return Object.freeze({
    append: target.append.bind(target),
    prepareAppend: target.prepareAppend.bind(target),
  })
}
