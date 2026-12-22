import type { AuditEventDetail } from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import { CompanyPayloadTooLargeError } from "@open-base/core/company/kernel/domain/errors"
import {
  AUDIT_CSV_HEADER,
  AUDIT_CSV_MAX_BYTES,
  auditCsvRow,
} from "@open-base/core/company/audit/lib/audit-csv"

const UTF8_ENCODER = new TextEncoder()

/** Incremental byte guard used by chunked repository export without retaining a second CSV copy. */
export class AuditCsvByteCounter {
  private byteLength = UTF8_ENCODER.encode(AUDIT_CSV_HEADER).byteLength

  get remainingBytes(): number {
    return AUDIT_CSV_MAX_BYTES - this.byteLength
  }

  add(row: AuditEventDetail): void {
    this.byteLength += UTF8_ENCODER.encode(auditCsvRow(row)).byteLength

    if (this.byteLength > AUDIT_CSV_MAX_BYTES) {
      throw new CompanyPayloadTooLargeError("audit export is too large", "audit_export_too_large")
    }
  }
}
