import { AuditCsvValue } from "@open-base/core/company/audit/domain/values/audit-csv.value"
import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import { PayloadTooLargeError } from "@open-base/core/lib/errors"

/** Renders an RFC 4180 audit export with a fixed header and a fail-closed UTF-8 byte cap. */
export function toAuditCsv(rows: ReadonlyArray<AuditEventDetailValue>): string {
  const csv = new AuditCsvValue({ rows })

  if (csv.exceedsLimit) {
    throw new PayloadTooLargeError("audit export is too large", "audit_export_too_large")
  }

  return csv.toString()
}
