import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { expect, test } from "vitest"

test("発令が記録した上長の対応は更新も削除もできず、その後の上長変更を保存できる", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  await f.assignEmployeeCode(f.people[1]!.employeeId, "MANAGER-001")
  await f.assignEmployeeCode(f.people[2]!.employeeId, "MANAGER-002")
  const changeManager = (eventOn: string, managerEmployeeCode: string) =>
    f.personnel(
      {
        kind: "manager_changed",
        eventOn: CalendarDateValue.restore(eventOn),
        employeeCode: "EMPLOYEE-001",
        departmentCode: "TEAM",
        assignmentType: "primary",
        managerEmployeeCode,
      },
      `manager:${eventOn}`,
    )
  const bindings = async () =>
    (
      await f.database
        .prepare("SELECT * FROM company_personnel_reporting_bindings ORDER BY resource_id")
        .all()
    ).results
  expect(await changeManager("2030-01-01", "MANAGER-001")).toMatchObject({ replayed: false })
  const before = await bindings()
  expect(before).toHaveLength(1)

  for (const sql of [
    "UPDATE company_personnel_reporting_bindings SET recorded_by_action_id = NULL",
    "DELETE FROM company_personnel_reporting_bindings",
  ]) {
    await expect(f.database.prepare(sql).run()).rejects.toThrow("immutable")
  }
  expect(await bindings()).toEqual(before)
  expect(await changeManager("2030-04-01", "MANAGER-002")).toMatchObject({ replayed: false })
  expect((await f.publicReporting("2030-04-01"))[0]?.attributes.managerEmployeeId).toBe(
    f.people[2]!.employeeId,
  )
})
