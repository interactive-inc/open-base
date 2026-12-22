import { expect, test } from "vitest"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { PersonnelTimeline } from "@open-base/core/company/personnel/lib/personnel-timeline"
import { personnelActionInputSchema } from "@open-base/core/company/personnel/lib/lifecycle-types"

test("同じ発令を再投影すると同じ期間IDになり、元の記録は変わらない", () => {
  const props = {
    schedule: { employments: [], statuses: [], assignments: [], responsibilities: [] },
    organizationSchedules: [],
    employees: [],
    departments: [],
    command: {
      employeeId: restoreOpaqueWorkforceId("employee", "employee:initial"),
      recordedAt: 100,
      actionId: crypto.randomUUID(),
      input: personnelActionInputSchema.parse({
        kind: "initial_state",
        employeeCode: "INITIAL",
        eventOn: "2026-01-01",
        initialStatus: "active",
        employmentType: "PART_TIME",
        departmentCode: null,
        positionTitle: null,
        managerEmployeeCode: null,
      }),
    },
  }
  const timeline = new PersonnelTimeline(props)
  const employment = timeline.addEmployment("2026-01-01")
  expect(timeline.schedule.employments).toEqual([employment])
  expect(timeline.mutations).toHaveLength(1)
  expect(props.schedule.employments).toHaveLength(0)
  expect(new PersonnelTimeline(props).addEmployment("2026-01-01")).toEqual(employment)
})
