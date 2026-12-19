import { DomainError } from "@open-base/core/lib/errors"

export type WorkforceStateResolutionCode =
  | "employment_state_ambiguous"
  | "status_state_missing"
  | "status_state_ambiguous"
  | "primary_assignment_state_ambiguous"

export class CompanyTimeZoneError extends DomainError {
  constructor(options?: ErrorOptions) {
    super("company time zone is unavailable", options)
    this.name = "CompanyTimeZoneError"
  }
}

export class InvalidCompanyActorError extends DomainError {
  readonly code = "invalid_company_actor"

  constructor() {
    super("company actor is not canonical")
    this.name = "InvalidCompanyActorError"
  }
}

export class InvalidEmployeeError extends DomainError {
  readonly code = "invalid_employee"

  constructor() {
    super("employee profile is not canonical")
    this.name = "InvalidEmployeeError"
  }
}

export class InvalidOrganizationResponsibilityTypeError extends DomainError {
  readonly code = "invalid_organization_responsibility_type"

  constructor() {
    super("organization responsibility type is not canonical")
    this.name = "InvalidOrganizationResponsibilityTypeError"
  }
}

export class InvalidWorkforceStateError extends DomainError {
  readonly code = "invalid_workforce_state"

  constructor() {
    super("workforce state is not canonical")
    this.name = "InvalidWorkforceStateError"
  }
}

export class WorkforceSnapshotChangedError extends DomainError {
  readonly code = "workforce_snapshot_changed"

  constructor() {
    super("company organization changed while workforce state was read")
    this.name = "WorkforceSnapshotChangedError"
  }
}

export class WorkforceStateResolutionError extends DomainError {
  constructor(readonly code: WorkforceStateResolutionCode) {
    super(code)
    this.name = "WorkforceStateResolutionError"
  }
}
