import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

type Props = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
}>

/** ある時点の従業員の氏名、従業員コード、連絡先。 */
export class EmployeeSnapshotValue {
  readonly id: Props["id"]
  readonly officialName: Props["officialName"]
  readonly employeeCode: Props["employeeCode"]
  readonly email: Props["email"]
  readonly phone: Props["phone"]

  constructor(props: Props) {
    this.id = props.id
    this.officialName = props.officialName
    this.employeeCode = props.employeeCode
    this.email = props.email
    this.phone = props.phone
    Object.freeze(this)
  }

  static create(props: Props): EmployeeSnapshotValue | InvalidEmployeeError {
    const snapshot = new EmployeeSnapshotValue(props)

    if (typeof props.officialName !== "string" || !snapshot.isCanonical) {
      return new InvalidEmployeeError()
    }

    return snapshot
  }

  /** 保存の方式によらず守る形か。保存済みの行をそのまま読んだときは、使う前に確かめる。 */
  get isCanonical(): boolean {
    return (
      new EmployeeTextValue({ field: "officialName", value: this.officialName }).isCanonical &&
      new EmployeeTextValue({ field: "employeeCode", value: this.employeeCode }).isCanonical &&
      new EmployeeTextValue({ field: "email", value: this.email }).isCanonical &&
      new EmployeeTextValue({ field: "phone", value: this.phone }).isCanonical
    )
  }
}
