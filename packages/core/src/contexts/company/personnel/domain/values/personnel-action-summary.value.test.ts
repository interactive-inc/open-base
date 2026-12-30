import { EmployeeLifecycleHistoryValue } from "@open-base/core/company/employment/domain/values/employee-lifecycle-history.value"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"
import { expect, test } from "vitest"

test("訂正で置き直せる発令を履歴の種類から確認する", () => {
  const summary = { kind: "corrected", eventOn: "2028-02-01", correctsActionId: "action-1" }
  expect(EmployeeLifecycleHistoryValue.kinds).toHaveLength(16)
  expect(new Set(EmployeeLifecycleHistoryValue.kinds).size).toBe(16)
  for (const replacementKind of [...EmployeeLifecycleHistoryValue.kinds, "unknown"]) {
    const result = PersonnelActionSummaryValue.create({ ...summary, replacementKind })
    expect(result instanceof Error).toBe(
      ["corrected", "initial_state", "employment_revised", "unknown"].includes(replacementKind),
    )
  }
})

test("採用時の雇用形態が省略された記録と全ての雇用形態を保持する", () => {
  const data = {
    kind: "hire",
    eventOn: "2028-02-01",
    department: null,
    positionTitle: null,
    managerEmployeeCode: null,
    status: "active",
  }
  expect(PersonnelActionSummaryValue.restore(data).detail).toEqual(data)
  for (const employmentType of ["FULL_TIME", "PART_TIME", "CONTRACT", "CONTRACTOR"]) {
    const summary = { ...data, employmentType }
    expect(PersonnelActionSummaryValue.restore(summary).detail).toEqual(summary)
  }
  expect(PersonnelActionSummaryValue.create({ ...data, employmentType: "unknown" })).toBeInstanceOf(
    Error,
  )
})
