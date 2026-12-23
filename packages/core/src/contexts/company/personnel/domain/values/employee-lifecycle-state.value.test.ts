import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { EmployeeLifecycleStateValue } from "@open-base/core/company/personnel/domain/values/employee-lifecycle-state.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:state")

function state(
  employmentPeriodId: ConstructorParameters<
    typeof EmployeeLifecycleStateValue
  >[0]["employmentPeriodId"],
) {
  return new EmployeeLifecycleStateValue({
    employeeId,
    employeeCode: "STATE",
    asOf: "2026-01-01",
    status: "active",
    employmentPeriodId,
    primaryAssignment: null,
    concurrentAssignments: [],
    responsibilities: [],
    responsibilityDepartmentCodes: [],
    employeeRevision: 1,
    organizationRevision: 1,
  })
}

function workforce(status: WorkforceStateValue["status"]) {
  return new WorkforceStateValue({
    employeeId,
    asOf: CalendarDateValue.restore("2026-01-01"),
    status,
    employmentId: null,
    primaryAssignment: null,
    concurrentAssignments: [],
    responsibilities: [],
  })
}

test("Workforceの在籍状態をlifecycleの公開語彙へ変換する", () => {
  expect(state(null).reconciledWith(workforce("PRE_HIRE"))).toMatchObject({ status: "prehire" })
  expect(state(null).reconciledWith(workforce("ACTIVE"))).toMatchObject({ status: "active" })
  expect(state(null).reconciledWith(workforce("ON_LEAVE"))).toMatchObject({ status: "leave" })
  expect(state(null).reconciledWith(workforce("TERMINATED"))).toMatchObject({ status: "retired" })
})

test("雇用が共通の状態と食い違えば、表示に使わせない", () => {
  const employmentId = WorkforceIdValue.restoreOpaque("employment", "employment:state")

  expect(state(employmentId).reconciledWith(workforce("ACTIVE"))).toBeInstanceOf(Error)
})
