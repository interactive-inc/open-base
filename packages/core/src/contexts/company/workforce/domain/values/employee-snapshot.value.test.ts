import { EmployeeSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { expect, test } from "vitest"

test("組織へ渡す従業員の値に、更新操作や台帳内部の項目を含めない", () => {
  const fields = {
    id: WorkforceIdValue.restoreOpaque("employee", "employee-1"),
    officialName: "Employee",
    employeeCode: "A1",
    phone: null,
    email: null,
  }
  const source = { ...fields, privateNote: "internal", rename: () => {} }
  const snapshot = EmployeeSnapshotValue.create(source)
  source.officialName = "Updated"
  expect(snapshot).toBeInstanceOf(EmployeeSnapshotValue)
  expect(snapshot).toEqual(fields)
  expect(Object.isFrozen(snapshot)).toBe(true)
  expect(EmployeeSnapshotValue.create({ ...fields, officialName: " " })).toBeInstanceOf(Error)
})
