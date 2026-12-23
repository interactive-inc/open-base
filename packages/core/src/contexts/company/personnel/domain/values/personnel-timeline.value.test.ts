import { expect, test } from "vitest"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { PersonnelTimelineValue } from "@open-base/core/company/personnel/domain/values/personnel-timeline.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

test("同じ発令を再投影すると同じ期間IDになり、元の記録は変わらない", () => {
  const props: ConstructorParameters<typeof PersonnelTimelineValue>[0] = {
    schedule: { employments: [], statuses: [], assignments: [], responsibilities: [] },
    organizationSchedules: [],
    employees: [],
    departments: [],
    command: {
      employeeId: WorkforceIdValue.restoreOpaque("employee", "employee:initial"),
      recordedAt: 100,
      actionId: crypto.randomUUID(),
      input: {
        kind: "initial_state",
        employeeCode: "INITIAL",
        eventOn: CalendarDateValue.restore("2026-01-01"),
        initialStatus: "active",
        employmentType: "PART_TIME",
        departmentCode: null,
        positionTitle: null,
        managerEmployeeCode: null,
      },
    },
  }
  const timeline = new PersonnelTimelineValue(props)
  const employment = timeline.addEmployment("2026-01-01")
  expect(timeline.schedule.employments).toEqual([employment])
  expect(timeline.mutations).toHaveLength(1)
  expect(props.schedule.employments).toHaveLength(0)
  expect(new PersonnelTimelineValue(props).addEmployment("2026-01-01")).toEqual(employment)
})
