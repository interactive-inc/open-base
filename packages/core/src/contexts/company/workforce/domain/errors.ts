import { DomainError } from "@open-base/core/lib/errors"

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

export class WorkforceSnapshotChangedError extends DomainError {
  readonly code = "workforce_snapshot_changed"

  constructor() {
    super("company organization changed while workforce state was read")
    this.name = "WorkforceSnapshotChangedError"
  }
}

/** 同じ日に主務が二つある。どちらかを選んで判断の資格を決めない。 */
export class WorkforceStateResolutionError extends DomainError {
  readonly code = "primary_assignment_state_ambiguous"

  constructor() {
    super("employee has more than one primary assignment")
    this.name = "WorkforceStateResolutionError"
  }
}
