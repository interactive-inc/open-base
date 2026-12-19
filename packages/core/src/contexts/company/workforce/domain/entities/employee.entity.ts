import {
  employeeSnapshot,
  type EmployeeProps,
} from "@open-base/core/company/workforce/domain/definitions/employee-snapshot.definition"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

/** Companyで働く人の安定した識別子と正規プロフィールを所有するEntity。 */
export class EmployeeEntity {
  readonly id: EmployeeId
  readonly officialName: string
  readonly employeeCode: string | null
  readonly email: string | null
  readonly phone: string | null

  private constructor(props: EmployeeProps) {
    this.id = props.id
    this.officialName = props.officialName
    this.employeeCode = props.employeeCode
    this.email = props.email
    this.phone = props.phone
    Object.freeze(this)
  }

  static restore(props: EmployeeProps): EmployeeEntity | InvalidEmployeeError {
    const snapshot = employeeSnapshot(props)
    if (snapshot instanceof Error) return snapshot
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
