import { expect, test } from "vitest"
import {
  InvalidCalendarDateError,
  InvalidWorkforceIdError,
} from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { InvalidOrganizationPeriodProjectionError } from "@open-base/core/company/organization/domain/errors"
import { AttachOrganizationPeriods } from "@open-base/core/company/organization/interface/queries/attach-organization-periods"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Rows = Parameters<AttachOrganizationPeriods["execute"]>[0]

const period = {
  periodId: "period-a",
  revision: 1,
  employmentId: "employment",
  employeeId: "employee",
  organizationUnitId: "unit",
  startsOn: "2024-02-29",
  endsOn: null,
  isVoid: 0,
  recordedByActionId: "action",
  recordedAt: 42,
}

const assignment = {
  ...period,
  assignmentType: "PRIMARY",
  positionTitle: null,
  managerEmployeeId: null,
}

function attach(rows: Readonly<Partial<Pick<Rows, "assignmentRows" | "responsibilityRows">>>) {
  const schedules = new AttachOrganizationPeriods().execute({
    schedules: [
      new WorkforceScheduleValue({
        employeeId: WorkforceIdValue.restoreOpaque("employee", "employee"),
        employments: [],
        statuses: [],
        assignments: [],
        responsibilities: [],
      }),
    ],
    assignmentRows: rows.assignmentRows ?? [],
    responsibilityRows: rows.responsibilityRows ?? [],
  })
  return schedules[0]
}

test("記録時刻はミリ秒で扱い、数値はそのまま返す", () => {
  const recordedAt = (value: number | Date) =>
    attach({ assignmentRows: [{ ...assignment, recordedAt: value }] })?.assignments[0]?.recordedAt

  expect(recordedAt(0)).toBe(0)
  expect(recordedAt(new Date(42))).toBe(42)
})

test("期間ごとの最新の版を選び、開始日、期間IDの順に並べる", () => {
  const earlier = { ...assignment, periodId: "period-c", startsOn: "2023-01-01" }
  const sameDay = { ...assignment, periodId: "period-b" }
  const latest = { ...assignment, revision: 2, isVoid: 1 }
  const rows = [sameDay, latest, earlier, assignment]
  const expected = [
    { ...earlier, isVoid: false },
    { ...latest, isVoid: true },
    { ...sameDay, isVoid: false },
  ]

  expect(attach({ assignmentRows: rows })?.assignments).toEqual(expected)
  expect(attach({ assignmentRows: [...rows].reverse() })?.assignments).toEqual(expected)
  expect(attach({})?.assignments).toEqual([])
})

test("共通項目を復元し、不正な識別子や存在しない日付は拒否する", () => {
  expect(
    attach({ assignmentRows: [{ ...assignment, endsOn: "2024-03-01" }] })?.assignments[0]?.endsOn,
  ).toBe("2024-03-01")
  expect(() => attach({ assignmentRows: [{ ...assignment, employeeId: "" }] })).toThrow(
    InvalidWorkforceIdError,
  )
  expect(() => attach({ assignmentRows: [{ ...assignment, endsOn: "2024-02-30" }] })).toThrow(
    InvalidCalendarDateError,
  )
})

test("所属は上長の有無を保持し、未知の所属区分を拒否する", () => {
  const managed = { ...assignment, managerEmployeeId: "manager" }

  expect(attach({ assignmentRows: [assignment] })?.assignments).toEqual([
    { ...assignment, isVoid: false },
  ])
  expect(attach({ assignmentRows: [managed] })?.assignments).toEqual([
    { ...managed, isVoid: false },
  ])
  expect(() => attach({ assignmentRows: [{ ...assignment, assignmentType: "UNKNOWN" }] })).toThrow(
    InvalidOrganizationPeriodProjectionError,
  )
})

test("責任の区分は規定の形式だけを受け付ける", () => {
  const responsibility = { ...period, responsibilityType: "UNIT_LEAD" }

  expect(attach({ responsibilityRows: [responsibility] })?.responsibilities).toEqual([
    { ...responsibility, isVoid: false },
  ])
  expect(() =>
    attach({ responsibilityRows: [{ ...period, responsibilityType: "unit lead" }] }),
  ).toThrow(InvalidOrganizationPeriodProjectionError)
})

test("渡していない従業員の期間が混ざっていれば拒否する", () => {
  expect(() => attach({ assignmentRows: [{ ...assignment, employeeId: "other" }] })).toThrow(
    InvalidOrganizationPeriodProjectionError,
  )
})
