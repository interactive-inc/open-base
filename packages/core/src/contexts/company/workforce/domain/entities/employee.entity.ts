import {
  type EmployeeProps,
  EmployeeSnapshotValue,
} from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

type Props = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
}>

/** Companyで働く人の安定した識別子と正規プロフィールを所有するEntity。 */
export class EmployeeEntity {
  readonly id: EmployeeId
  readonly officialName: string
  readonly employeeCode: string | null
  readonly email: string | null
  readonly phone: string | null

  private constructor(props: Props) {
    this.id = props.id
    this.officialName = props.officialName
    this.employeeCode = props.employeeCode
    this.email = props.email
    this.phone = props.phone
    Object.freeze(this)
  }

  static restore(props: EmployeeProps): EmployeeEntity | InvalidEmployeeError {
    const snapshot = EmployeeSnapshotValue.create(props)

    if (snapshot instanceof Error) {
      return snapshot
    }

    return new EmployeeEntity(snapshot)
  }

  withOfficialName(officialName: string): EmployeeEntity | InvalidEmployeeError {
    return EmployeeEntity.restore({ ...this.toProps(), officialName })
  }

  withPhone(phone: string | null): EmployeeEntity | InvalidEmployeeError {
    return EmployeeEntity.restore({ ...this.toProps(), phone })
  }

  toProps(): EmployeeProps {
    return {
      id: this.id,
      officialName: this.officialName,
      employeeCode: this.employeeCode,
      email: this.email,
      phone: this.phone,
    }
  }
}
