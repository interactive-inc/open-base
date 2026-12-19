import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/domain/definitions/is-canonical-employee-text.definition"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type EmployeeProps = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
}>

export function employeeSnapshot(props: EmployeeProps): EmployeeProps | InvalidEmployeeError {
  if (
    typeof props.officialName !== "string" ||
    !isCanonicalEmployeeText(props.officialName, 200) ||
    !isCanonicalEmployeeText(props.employeeCode, 64) ||
    !isCanonicalEmployeeText(props.email, 320) ||
    !isCanonicalEmployeeText(props.phone, 64)
  ) {
    return new InvalidEmployeeError()
  }

  return Object.freeze({
    id: props.id,
    employeeCode: props.employeeCode,
    officialName: props.officialName,
    email: props.email,
    phone: props.phone,
  })
}
