import { describe, expect, test } from "vitest"
import { CompanyPersonnelReportingChangeValue } from "@open-base/core/company/organization/domain/values/company-personnel-reporting-change.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const january = CalendarDateValue.restore("2030-01-01")
const march = CalendarDateValue.restore("2030-03-01")
const april = CalendarDateValue.restore("2030-04-01")
const july = CalendarDateValue.restore("2030-07-01")
const scope = {
  resourceId: "line:one",
  employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
  organizationUnitId: "0190005f-0000-7000-8000-c9ae95875c9c",
}

function version(
  revision: number,
  start = march,
  manager = "manager:one",
  state: "active" | "void" = "active",
) {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "reporting-relation",
    id: scope.resourceId,
    revision,
    state,
    effectiveFrom: start,
    effectiveTo: null,
    attributes: {
      employeeId: scope.employeeId,
      organizationUnitId: scope.organizationUnitId,
      managerEmployeeId: manager,
    },
  })
  if (resource instanceof Error) {
    throw resource
  }
  return resource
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

describe("CompanyPersonnelReportingChangeValue", () => {
  test("役職による所属の分割だけでは指揮命令の版を増やさない", () => {
    const history = [version(1)]
    const value = CompanyPersonnelReportingChangeValue.create({
      ...scope,
      history,
      basis: history,
      corrections: [],
      coverage: [
        { startsOn: january, endsOn: march },
        { startsOn: march, endsOn: april },
        { startsOn: april, endsOn: null },
      ],
    })
    if (value instanceof Error) {
      throw value
    }
    expect(value.resources).toEqual([])
  })

  test("現在の上長変更は将来の明示した上長予約を保つ", () => {
    const history = [version(1), version(2, july, "manager:future")]
    const value = CompanyPersonnelReportingChangeValue.create({
      ...scope,
      history,
      basis: history,
      corrections: [],
      coverage: [{ startsOn: january, endsOn: null }],
      replacement: { startsOn: april, endsOn: july, managerEmployeeId: "manager:current" },
    })
    if (value instanceof Error) {
      throw value
    }
    expect(periods([...history, ...value.resources])).toEqual([
      {
        employeeId: scope.employeeId,
        organizationUnitId: scope.organizationUnitId,
        managerEmployeeId: "manager:one",
        startsOn: march,
        endsOn: april,
      },
      {
        employeeId: scope.employeeId,
        organizationUnitId: scope.organizationUnitId,
        managerEmployeeId: "manager:current",
        startsOn: april,
        endsOn: july,
      },
      {
        employeeId: scope.employeeId,
        organizationUnitId: scope.organizationUnitId,
        managerEmployeeId: "manager:future",
        startsOn: july,
        endsOn: null,
      },
    ])
  })

  test("所属の空白と終了を補わず、上長なしの指定後も旧版を復活させない", () => {
    const history = [version(1, january)]
    const value = CompanyPersonnelReportingChangeValue.create({
      ...scope,
      history,
      basis: history,
      corrections: [],
      coverage: [
        { startsOn: january, endsOn: march },
        { startsOn: april, endsOn: july },
      ],
      replacement: { startsOn: april, endsOn: july, managerEmployeeId: null },
    })
    if (value instanceof Error) {
      throw value
    }
    expect(periods([...history, ...value.resources])).toEqual([
      {
        employeeId: scope.employeeId,
        organizationUnitId: scope.organizationUnitId,
        managerEmployeeId: "manager:one",
        startsOn: january,
        endsOn: march,
      },
    ])
  })

  test("取消対象の記録前を基に訂正し、確認した後続版を保持する", () => {
    const original = version(1, january)
    const history = [
      original,
      version(2, march, "manager:wrong"),
      version(3, july, "manager:future"),
    ]
    const value = CompanyPersonnelReportingChangeValue.create({
      ...scope,
      history,
      basis: [original, history[2]!],
      corrections: [],
      coverage: [{ startsOn: january, endsOn: null }],
      replacement: { startsOn: april, endsOn: july, managerEmployeeId: "manager:correct" },
    })
    if (value instanceof Error) {
      throw value
    }
    expect(
      periods([...history, ...value.resources]).map((period) => [
        period.startsOn,
        period.managerEmployeeId,
      ]),
    ).toEqual([
      [january, "manager:one"],
      [march, "manager:one"],
      [april, "manager:correct"],
      [july, "manager:future"],
    ])
  })

  test("所属範囲の変更は、開始日を直す前の上長を復活させない", () => {
    const history = [version(1, january, "manager:wrong"), version(2, march)]
    const corrections = [
      {
        type: "reporting-relation" as const,
        id: scope.resourceId,
        revision: 2,
        correctsRevision: 1,
      },
    ]
    const value = CompanyPersonnelReportingChangeValue.create({
      ...scope,
      history,
      basis: history,
      corrections,
      coverage: [{ startsOn: january, endsOn: july }],
    })
    if (value instanceof Error) {
      throw value
    }
    expect(
      periods([...history, ...value.resources], corrections).map((period) => [
        period.startsOn,
        period.endsOn,
        period.managerEmployeeId,
      ]),
    ).toEqual([[march, july, "manager:one"]])
  })
})
