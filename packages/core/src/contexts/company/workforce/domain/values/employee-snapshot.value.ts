import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/lib/employee-text"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type EmployeeProps = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
}>

type Props = EmployeeProps

export class EmployeeSnapshotValue {
  readonly id: Props["id"]
  readonly officialName: Props["officialName"]
  readonly employeeCode: Props["employeeCode"]
  readonly email: Props["email"]
  readonly phone: Props["phone"]

  private constructor(props: Props) {
    this.id = props.id
    this.officialName = props.officialName
    this.employeeCode = props.employeeCode
    this.email = props.email
    this.phone = props.phone
    Object.freeze(this)
  }

  static create(props: Props): EmployeeSnapshotValue | InvalidEmployeeError {
    if (
      typeof props.officialName !== "string" ||
      !isCanonicalEmployeeText(props.officialName, 200) ||
      !isCanonicalEmployeeText(props.employeeCode, 64) ||
      !isCanonicalEmployeeText(props.email, 320) ||
      !isCanonicalEmployeeText(props.phone, 64)
    ) {
      return new InvalidEmployeeError()
    }

    return new EmployeeSnapshotValue(props)
  }
}
