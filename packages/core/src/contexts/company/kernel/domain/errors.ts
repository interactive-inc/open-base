import { type WorkforceIdKind } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { DomainError } from "@open-base/core/lib/errors"

export type CompanyResourceValidationCode =
  | "invalid_identifier"
  | "invalid_revision"
  | "invalid_period"
  | "invalid_retirement_period"
  | "invalid_attributes"
  | "invalid_resource"
  | "invalid_officer_term"
  | "unlinked_start_correction"
  | "invalid_organization"
  | "invalid_change"
  | "invalid_query"

export class CompanyOperationError extends DomainError {
  constructor(
    message: string,
    readonly code: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = new.target.name
  }
}

export class CompanyConflictError extends CompanyOperationError {
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
  }
}

export class CompanyForbiddenError extends CompanyOperationError {
  constructor(
    message = "この操作を行う権限がありません。",
    code = "forbidden",
    options?: ErrorOptions,
  ) {
    super(message, code, options)
  }
}

export class CompanyNotFoundError extends CompanyOperationError {
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
  }
}

export class CompanySnapshotRevisionError extends DomainError {
  constructor() {
    super("Company snapshot revision is unavailable")
    this.name = "CompanySnapshotRevisionError"
  }
}

export class CompanyResourceValidationError extends DomainError {
  constructor(readonly code: CompanyResourceValidationCode) {
    super(code)
    this.name = "CompanyResourceValidationError"
  }
}

export class CompanyPayloadTooLargeError extends CompanyOperationError {
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
  }
}

export class CompanyUnavailableError extends CompanyOperationError {
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
  }
}

export class CompanyUnexpectedError extends CompanyOperationError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "unexpected", options)
  }
}

export class CompanyUniqueConstraintError extends DomainError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "CompanyUniqueConstraintError"
  }
}

export class CompanyValidationError extends CompanyOperationError {
  constructor(message: string, code: string, options?: ErrorOptions) {
    super(message, code, options)
  }
}

export class InvalidCalendarDateError extends DomainError {
  readonly code = "invalid_calendar_date"

  constructor() {
    super("invalid calendar date")
    this.name = "InvalidCalendarDateError"
  }
}

export class InvalidBusinessDateError extends DomainError {
  constructor(options?: ErrorOptions) {
    super("business date is invalid", options)
    this.name = "InvalidBusinessDateError"
  }
}

export class InvalidWorkforceIdError extends DomainError {
  readonly code = "invalid_workforce_id"

  constructor(readonly kind: WorkforceIdKind) {
    super(`invalid ${kind} id`)
    this.name = "InvalidWorkforceIdError"
  }
}
