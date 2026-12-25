import { DomainError } from "@open-base/core/lib/errors"

type CompanyResourceValidationCode =
  | "invalid_identifier"
  | "invalid_revision"
  | "invalid_period"
  | "invalid_retirement_period"
  | "invalid_attributes"
  | "invalid_resource"
  | "invalid_officer_term"
  | "unlinked_start_correction"
  | "external_account_in_use"
  /** Account か従業員が、既に別の相手と結び付いている。 */
  | "account_link_in_use"
  /** 部署の識別子を、台帳に載らないチームが使っている。 */
  | "unit_id_in_use"
  /** 記録の持ち主を変えようとした。 */
  | "owner_changed"
  /** 参照先が無いか、記録の期間の途中で終わる。 */
  | "reference_not_covered"
  /** 雇用主の法人が無いか、雇用の途中で終わる。 */
  | "employer_not_covered"
  /** 同じ席、同じ人の主務、同じコードなどを、同じ日に二つの記録が占める。 */
  | "period_overlap"
  /** 上長か親の部署をたどると自分へ戻る。 */
  | "hierarchy_cycle"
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

  constructor(readonly kind: string) {
    super(`invalid ${kind} id`)
    this.name = "InvalidWorkforceIdError"
  }
}

export class CompanyTimeZoneError extends DomainError {
  constructor(options?: ErrorOptions) {
    super("company time zone is unavailable", options)
    this.name = "CompanyTimeZoneError"
  }
}
