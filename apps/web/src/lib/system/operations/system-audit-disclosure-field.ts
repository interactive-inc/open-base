import type { PreparedSystemAuditDisclosure } from "@open-base/core/system/audit/interface/ports/audit-disclosure"
import { SystemAuditDisclosureSqlAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-audit-disclosure-sql.adapter"

/** 開示が許された監査列だけを検索条件へ渡す。 */
export function systemAuditDisclosureField(
  disclosure: PreparedSystemAuditDisclosure,
  field: Parameters<SystemAuditDisclosureSqlAdapter["field"]>[0],
) {
  return new SystemAuditDisclosureSqlAdapter(disclosure).field(field)
}
