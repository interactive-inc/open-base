import type { WorkforceInvariantCode } from "@open-base/core/company/organization/lib/workforce-invariant"

type Props = Readonly<{
  code: WorkforceInvariantCode
  message: string
}>

export class WorkforceInvariantViolationValue {
  readonly code: WorkforceInvariantCode
  readonly message: string
  constructor(props: Props) {
    this.code = props.code
    this.message = props.message
    Object.freeze(this)
  }
}
