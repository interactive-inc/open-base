import type { AuditEventDetail } from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import { PayloadTooLargeError } from "@open-base/core/lib/errors"
import {
  AUDIT_CSV_HEADER,
  AUDIT_CSV_MAX_BYTES,
  auditCsvRow,
} from "@open-base/core/company/audit/lib/audit-csv"

const UTF8_ENCODER = new TextEncoder()

/** Renders an RFC 4180 audit export with a fixed header and a fail-closed UTF-8 byte cap. */
export function toAuditCsv(rows: ReadonlyArray<AuditEventDetail>): string {
  const chunks = [AUDIT_CSV_HEADER]
  let byteLength = UTF8_ENCODER.encode(AUDIT_CSV_HEADER).byteLength

  for (const row of rows) {
    const encoded = auditCsvRow(row)
    byteLength += UTF8_ENCODER.encode(encoded).byteLength
    if (byteLength > AUDIT_CSV_MAX_BYTES) {
      throw new PayloadTooLargeError("audit export is too large", "audit_export_too_large")
    }
    chunks.push(encoded)
  }

  return chunks.join("")
}
