import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import { isCanonicalEmployee } from "@open-base/core/company/workforce/domain/definitions/is-canonical-employee.definition"
import type { WorkforceInvariantViolation } from "@open-base/core/company/organization/domain/definitions/workforce-invariant.definition"
import type { WorkforceSchedule } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function validateWorkforceEmployee(
  schedule: WorkforceSchedule,
): WorkforceInvariantViolation | null {
  const { employee } = schedule
  if (!isCanonicalEmployee(employee)) {
    return new WorkforceInvariantViolationValue(
      "invalid_employee",
      "employee profile is not canonical",
    )
  }

  if (schedule.accountLink !== null && schedule.accountLink.employeeId !== employee.id) {
    return new WorkforceInvariantViolationValue(
      "account_link_mismatch",
      "account link belongs to another employee",
    )
  }
  return null
}
