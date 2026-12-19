import { DomainError } from "@open-base/core/lib/errors"

export type OrganizationalAuthorityErrorCode =
  | "organizational_authority_snapshot_invalid"
  | "organizational_authority_employee_duplicate"
  | "organizational_authority_state_as_of_mismatch"
  | "organizational_authority_state_invalid"
  | "organizational_authority_period_invalid"
  | "organizational_authority_period_duplicate"
  | "organizational_authority_employee_reference_missing"
  | "organizational_authority_subject_missing"
  | "organizational_authority_account_employee_duplicate"
  | "organizational_authority_account_duplicate"
  | "organizational_authority_account_employee_missing"
  | "organizational_authority_manager_cycle"
  | "organizational_authority_reporting_source_conflict"

export type OrganizationChangeValidationCode =
  | "empty_change"
  | "invalid_revision"
  | "invalid_operation"
  | "invalid_audit"
  | "invalid_identity"
  | "unknown_employee"
  | "invalid_organization"
  | "invalid_workforce"

export class InvalidOrganizationLifecycleStateError extends DomainError {
  readonly code = "invalid_organization_lifecycle_state"

  constructor() {
    super("organization lifecycle state is missing or invalid")
    this.name = "InvalidOrganizationLifecycleStateError"
  }
}

export class InvalidOrganizationPeriodProjectionError extends DomainError {
  readonly code = "invalid_organization_period_projection"

  constructor() {
    super("organization period rows cannot be projected to the canonical workforce model")
    this.name = "InvalidOrganizationPeriodProjectionError"
  }
}

export class InvalidOrganizationUnitProjectionError extends DomainError {
  readonly code = "invalid_organization_unit_projection"

  constructor() {
    super("organization unit rows cannot be projected to the canonical model")
    this.name = "InvalidOrganizationUnitProjectionError"
  }
}

export class OrganizationChangeValidationError extends DomainError {
  constructor(readonly code: OrganizationChangeValidationCode) {
    super(code)
    this.name = "OrganizationChangeValidationError"
  }
}

export class OrganizationalAuthorityError extends DomainError {
  constructor(readonly code: OrganizationalAuthorityErrorCode) {
    super(code)
    this.name = "OrganizationalAuthorityError"
  }
}

export class UnresolvableWorkflowStepError extends DomainError {
  constructor(readonly stepKey: string) {
    super(`workflow step has insufficient active approvers: ${stepKey}`)
    this.name = "UnresolvableWorkflowStepError"
    Object.freeze(this)
  }
}

export type CompanyGovernanceAuthorityErrorCode =
  | "governance_authority_snapshot_invalid"
  | "governance_authority_resource_ambiguous"
  | "governance_authority_reference_missing"
  | "governance_authority_account_link_ambiguous"
  | "governance_authority_collective_body_invalid"
  | "governance_authority_task_invalid"

export class CompanyGovernanceAuthorityError extends DomainError {
  constructor(readonly code: CompanyGovernanceAuthorityErrorCode) {
    super(code)
    this.name = "CompanyGovernanceAuthorityError"
  }
}
