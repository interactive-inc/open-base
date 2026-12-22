import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"

export type OpenAuditWriter = SystemAuditEventRepository

export const OpenAuditWriter = SystemAuditEventRepository
