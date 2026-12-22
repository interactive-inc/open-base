import { expect, test } from "vitest"
import {
  InvalidCalendarDateError,
  InvalidWorkforceIdError,
} from "@open-base/core/company/kernel/domain/errors"
import { InvalidOrganizationPeriodProjectionError } from "@open-base/core/company/organization/domain/errors"
import {
  OrganizationPeriodProjection,
  type PeriodProjectionRow,
} from "@open-base/core/company/organization/interface/queries/utils"

const row: PeriodProjectionRow = {
  periodId: "period-a",
  revision: 1,
  employmentId: "employment",
  employeeId: "employee",
  organizationUnitId: "unit",
  startsOn: "2024-02-29",
  endsOn: null,
  isVoid: false,
  recordedByActionId: "action",
  recordedAt: 42,
}

test("記録時刻はミリ秒で扱い、数値はそのまま返す", () => {
  expect(OrganizationPeriodProjection.timestamp(0)).toBe(0)
  expect(OrganizationPeriodProjection.timestamp(new Date(42))).toBe(42)
})

test("期間ごとの最新の版を選び、開始日、期間IDの順に並べる", () => {
  const earlier = { ...row, periodId: "period-c", startsOn: "2023-01-01" }
  const sameDay = { ...row, periodId: "period-b" }
  const latest = { ...row, revision: 2, isVoid: true }
  const rows = [sameDay, latest, earlier, row]
  expect(OrganizationPeriodProjection.latestRows(rows)).toEqual([earlier, latest, sameDay])
  expect(OrganizationPeriodProjection.latestRows([...rows].reverse())).toEqual([
    earlier,
    latest,
    sameDay,
  ])
  expect(OrganizationPeriodProjection.latestRows([])).toEqual([])
})

test("共通項目を復元し、不正な識別子や存在しない日付は拒否する", () => {
  expect(OrganizationPeriodProjection.common({ ...row, recordedAt: new Date(42) })).toEqual(row)
  expect(OrganizationPeriodProjection.common({ ...row, endsOn: "2024-03-01" }).endsOn).toBe(
    "2024-03-01",
  )
  expect(() => OrganizationPeriodProjection.common({ ...row, employeeId: "" })).toThrow(
    InvalidWorkforceIdError,
  )
  expect(() => OrganizationPeriodProjection.common({ ...row, endsOn: "2024-02-30" })).toThrow(
    InvalidCalendarDateError,
  )
})

test("所属は上長の有無を保持し、未知の所属区分を拒否する", () => {
  const assignment = {
    ...row,
    assignmentType: "PRIMARY",
    positionTitle: null,
    managerEmployeeId: null,
  }
  expect(OrganizationPeriodProjection.assignments([assignment])).toEqual([assignment])
  const managed = { ...assignment, managerEmployeeId: "manager" }
  expect(OrganizationPeriodProjection.assignments([managed])).toEqual([managed])
  expect(() =>
    OrganizationPeriodProjection.assignments([{ ...assignment, assignmentType: "UNKNOWN" }]),
  ).toThrow(InvalidOrganizationPeriodProjectionError)
})

test("責任の区分は規定の形式だけを受け付ける", () => {
  const responsibility = { ...row, responsibilityType: "UNIT_LEAD" }
  expect(OrganizationPeriodProjection.responsibilities([responsibility])).toEqual([responsibility])
  expect(() =>
    OrganizationPeriodProjection.responsibilities([{ ...row, responsibilityType: "unit lead" }]),
  ).toThrow(InvalidOrganizationPeriodProjectionError)
})
