import { describe, expect, test } from "vitest"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyReportingEmploymentChangeValue } from "@open-base/core/company/organization/domain/values/company-reporting-employment-change.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

function version(
  revision: number,
  startsOn: string,
  manager = "c58922fe-b891-4ee5-878e-e91b0cc75ca0",
  state: "active" | "void" = "active",
) {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "reporting-relation",
    id: "reporting:one",
    revision,
    state,
    effectiveFrom: CalendarDateValue.restore(startsOn),
    effectiveTo: null,
    attributes: {
      employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
      managerEmployeeId: manager,
      organizationUnitId: "0190005f-0000-7000-8000-c9ae95875c9c",
    },
  })
  if (resource instanceof Error) {
    throw resource
  }
  return resource
}

function change(
  history: ReadonlyArray<ResourceRevisionValue>,
  basis = history,
  end = "2030-07-01",
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  const value = CompanyReportingEmploymentChangeValue.create({
    employeeId: "c58922fe-b891-4ee5-878e-e91b0cc75ca0",
    history,
    basis,
    corrections,
    employments: [
      { startsOn: CalendarDateValue.restore("2030-01-01"), endsOn: CalendarDateValue.restore(end) },
    ],
  })
  if (value instanceof Error) {
    throw value
  }
  return value
}

function periods(
  history: ReadonlyArray<ResourceRevisionValue>,
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  return CompanyResourceEffectivePeriodsValue.create({
    versions: history,
    corrections,
  }).periods.map((period) => ({
    employeeId: period.version.readText("employeeId"),
    managerEmployeeId: period.version.readText("managerEmployeeId"),
    organizationUnitId: period.version.readText("organizationUnitId"),
    startsOn: period.startsOn,
    endsOn: period.endsOn,
  }))
}

describe("CompanyReportingEmploymentChangeValue", () => {
  test("元から雇用内で終了する関係と将来の別上長には版を加えない", () => {
    const history = [version(1, "2030-03-01"), version(2, "2030-05-01", "manager:two")]
    expect(change(history).resources).toEqual([])
  })

  test("退職前と別の上長への予約を保ち、退職後の再予約を取消す", () => {
    const history = [
      version(1, "2030-03-01"),
      version(2, "2030-09-01", "manager:two"),
      version(3, "2030-11-01"),
    ]
    const value = change(history)
    expect(
      periods([...history, ...value.resources]).map((period) => [
        period.startsOn,
        period.endsOn,
        period.managerEmployeeId,
      ]),
    ).toEqual([
      ["2030-03-01", "2030-07-01", "c58922fe-b891-4ee5-878e-e91b0cc75ca0"],
      ["2030-09-01", "2030-11-01", "manager:two"],
    ])
  })

  test("再入社は終了済みの上長関係を復活させない", () => {
    const before = [version(1, "2030-03-01")]
    const history = [...before, ...change(before).resources]
    const value = CompanyReportingEmploymentChangeValue.create({
      employeeId: "c58922fe-b891-4ee5-878e-e91b0cc75ca0",
      history,
      basis: history,
      corrections: [],
      employments: [
        {
          startsOn: CalendarDateValue.restore("2030-01-01"),
          endsOn: CalendarDateValue.restore("2030-07-01"),
        },
        { startsOn: CalendarDateValue.restore("2030-09-01"), endsOn: null },
      ],
    })
    if (value instanceof Error) {
      throw value
    }
    expect(value.resources).toEqual([])
    expect(periods(history)).toHaveLength(1)
  })

  test("退職日の訂正では元の関係を復元し、空白と取消を維持する", () => {
    const before = [
      version(1, "2030-03-01"),
      version(2, "2030-05-01", "c58922fe-b891-4ee5-878e-e91b0cc75ca0", "void"),
      version(3, "2030-06-01"),
    ]
    const history = [...before, ...change(before).resources]
    const corrected = change(history, before, "2030-08-01")
    expect(
      periods([...history, ...corrected.resources]).map((period) => [
        period.startsOn,
        period.endsOn,
      ]),
    ).toEqual([
      ["2030-03-01", "2030-05-01"],
      ["2030-06-01", "2030-07-01"],
      ["2030-07-01", "2030-08-01"],
    ])
  })

  test("終了日の訂正は同じ開始日の短縮版が持つ終端も復元する", () => {
    const original = version(1, "2030-03-01")
    const shortened = ResourceRevisionValue.create({
      ...original.toProps(),
      revision: 2,
      effectiveTo: CalendarDateValue.restore("2030-07-01"),
    })
    if (shortened instanceof Error) {
      throw shortened
    }
    const history = [original, shortened]
    const corrected = change(history, [original], "2030-08-01")
    expect(
      periods([...history, ...corrected.resources]).map((period) => [
        period.startsOn,
        period.endsOn,
      ]),
    ).toEqual([["2030-03-01", "2030-08-01"]])
  })

  test("退職日の訂正は、開始日を直す前の関係を復活させない", () => {
    const before = [version(1, "2030-02-01"), version(2, "2030-05-01")]
    const corrections = [
      {
        type: "reporting-relation" as const,
        id: "reporting:one",
        revision: 2,
        correctsRevision: 1,
      },
    ]
    const history = [...before, ...change(before, before, "2030-04-01", corrections).resources]
    const corrected = change(history, before, "2030-08-01", corrections)
    expect(
      periods([...history, ...corrected.resources], corrections).map((period) => [
        period.startsOn,
        period.endsOn,
      ]),
    ).toEqual([["2030-05-01", "2030-08-01"]])
  })

  test("版の欠落と別resourceの混入を拒否する", () => {
    expect(
      CompanyReportingEmploymentChangeValue.create({
        employeeId: "c58922fe-b891-4ee5-878e-e91b0cc75ca0",
        history: [version(2, "2030-03-01")],
        basis: [],
        corrections: [],
        employments: [],
      }),
    ).toBeInstanceOf(Error)
    const first = version(1, "2030-03-01")
    expect(
      CompanyReportingEmploymentChangeValue.create({
        employeeId: "c58922fe-b891-4ee5-878e-e91b0cc75ca0",
        history: [first],
        basis: [version(1, "2030-03-01")],
        corrections: [],
        employments: [],
      }),
    ).toBeInstanceOf(Error)
  })
})
