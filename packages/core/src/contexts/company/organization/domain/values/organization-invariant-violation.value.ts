import type { OrganizationInvariantCode } from "@open-base/core/company/organization/lib/organization-invariant"

type Props = Readonly<{
  code: OrganizationInvariantCode
  message: string
}>

export class OrganizationInvariantViolationValue {
  readonly code: OrganizationInvariantCode
  readonly message: string
  constructor(props: Props) {
    this.code = props.code
    this.message = props.message
    Object.freeze(this)
  }
}
