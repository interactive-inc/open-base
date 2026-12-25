import { DomainError } from "@open-base/core/lib/errors"

type OrganizationalAuthorityErrorCode =
  | "organizational_authority_state_invalid"
  | "organizational_authority_employee_reference_missing"
  | "organizational_authority_organization_reference_missing"
  | "organizational_authority_subject_missing"
  | "organizational_authority_account_employee_duplicate"
  | "organizational_authority_account_duplicate"
  | "organizational_authority_account_employee_missing"
  | "organizational_authority_manager_cycle"

export class InvalidOrganizationLifecycleStateError extends DomainError {
  readonly code = "invalid_organization_lifecycle_state"

  constructor() {
    super("organization lifecycle state is missing or invalid")
    this.name = "InvalidOrganizationLifecycleStateError"
  }
}

export class InvalidOrganizationUnitProjectionError extends DomainError {
  readonly code = "invalid_organization_unit_projection"

  constructor() {
    super("organization unit rows cannot be projected to the canonical model")
    this.name = "InvalidOrganizationUnitProjectionError"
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

/** 段階を通るかを、申請の本文から決められない。 */
export class UndecidableWorkflowStepError extends DomainError {
  constructor(stepKey: string, field: string) {
    super(`workflow step condition cannot be decided: ${stepKey}: ${field}`)
    this.name = "UndecidableWorkflowStepError"
    Object.freeze(this)
  }
}

type CompanyGovernanceAuthorityErrorCode =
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
