type Props = Readonly<{
  code:
    | "invalid_snapshot"
    | "invalid_period"
    | "duplicate_period"
    | "organization_unit_overlap"
    | "organization_code_overlap"
    | "invalid_parent"
    | "parent_not_active"
    | "hierarchy_cycle"
  message: string
}>

/** 組織単位の期間が、一つの整合した組織にならない理由。 */
export class OrganizationInvariantViolationValue {
  readonly code: Props["code"]
  readonly message: string

  constructor(props: Props) {
    this.code = props.code
    this.message = props.message
    Object.freeze(this)
  }
}
