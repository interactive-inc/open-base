import { DomainError } from "@open-base/core/lib/errors"

export class CompanyAccountNameManagedByEmployeeError extends DomainError {
  readonly code = "account_name_managed_by_employee"

  constructor(options?: ErrorOptions) {
    super("account name is managed by the employee record", options)
    this.name = "CompanyAccountNameManagedByEmployeeError"
  }
}

export type AccountEmployeeLinkResolutionCode =
  | "account_link_ambiguous"
  | "account_link_account_mismatch"
  | "account_link_employee_mismatch"

export class AccountEmployeeLinkResolutionError extends DomainError {
  constructor(readonly code: AccountEmployeeLinkResolutionCode) {
    super(code)
    this.name = "AccountEmployeeLinkResolutionError"
  }
}
