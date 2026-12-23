import {
  CompanyPayloadTooLargeError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"

export class AuditUnavailableError extends CompanyUnavailableError {
  constructor(cause: unknown) {
    super("audit events are unavailable", "audit_unavailable", { cause })
  }
}

export class AuditExportTooLargeError extends CompanyPayloadTooLargeError {
  constructor() {
    super("audit export is too large", "audit_export_too_large")
  }
}

export class InvalidAuditQueryError extends CompanyValidationError {
  constructor(cause: unknown) {
    super("audit query is invalid", "audit_invalid_query", { cause })
  }
}

export class InvalidAuditCursorError extends CompanyValidationError {
  constructor(cause?: unknown) {
    super("audit cursor is invalid", "invalid_audit_cursor", { cause })
  }
}
