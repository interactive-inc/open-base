import {
  CompanyUnavailableError,
  CompanyPayloadTooLargeError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"

function unavailable(cause: unknown): CompanyUnavailableError {
  return new CompanyUnavailableError("audit events are unavailable", "audit_unavailable", { cause })
}

function exportTooLarge(): CompanyPayloadTooLargeError {
  return new CompanyPayloadTooLargeError("audit export is too large", "audit_export_too_large")
}

function invalidQuery(cause: unknown): CompanyValidationError {
  return new CompanyValidationError("audit query is invalid", "audit_invalid_query", { cause })
}

function invalidCursorBinding(cause?: unknown): CompanyValidationError {
  return new CompanyValidationError("audit cursor is invalid", "invalid_audit_cursor", { cause })
}

function rethrowRepositoryError(error: unknown): never {
  if (
    error instanceof CompanyValidationError ||
    error instanceof CompanyPayloadTooLargeError ||
    error instanceof CompanyUnavailableError
  ) {
    throw error
  }

  throw unavailable(error)
}

export const auditErrors = Object.freeze({
  unavailable,
  exportTooLarge,
  invalidQuery,
  invalidCursorBinding,
  rethrowRepositoryError,
})
