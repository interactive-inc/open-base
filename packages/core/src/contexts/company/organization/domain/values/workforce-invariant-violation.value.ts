type Props = Readonly<{
  code:
    | "invalid_employee"
    | "invalid_period"
    | "duplicate_period"
    | "employee_mismatch"
    | "employment_overlap"
    | "status_outside_employment"
    | "status_gap_or_overlap"
    | "assignment_outside_employment"
    | "inactive_organization_unit"
    | "primary_assignment_overlap"
    | "assignment_overlap"
    | "self_manager"
    | "responsibility_outside_employment"
    | "invalid_responsibility"
    | "responsibility_without_assignment"
    | "responsibility_overlap"
    | "manager_not_active"
    | "manager_cycle"
    | "account_link_mismatch"
    | "duplicate_account_link"
  message: string
}>

/** 従業員の雇用、状態、所属、責任が、組織と整合しない理由。 */
export class WorkforceInvariantViolationValue {
  readonly code: Props["code"]
  readonly message: string

  constructor(props: Props) {
    this.code = props.code
    this.message = props.message
    Object.freeze(this)
  }
}
