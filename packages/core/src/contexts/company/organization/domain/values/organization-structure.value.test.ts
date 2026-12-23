import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { describe, expect, test } from "vitest"

const rootId = WorkforceIdValue.restore("organization_unit", testLiteralId("company"))
const divisionId = WorkforceIdValue.restore("organization_unit", testLiteralId("division"))
const teamId = WorkforceIdValue.restore("organization_unit", testLiteralId("team"))

function period(
  overrides: Partial<OrganizationUnitPeriodValue> &
    Pick<OrganizationUnitPeriodValue, "organizationUnitId" | "code" | "kind">,
): OrganizationUnitPeriodValue {
  return {
    periodId: WorkforceIdValue.restore(
      "period",
      testLiteralId(`period:${overrides.organizationUnitId}`),
    ),
    revision: 1,
    startsOn: CalendarDateValue.restore("2026-01-01"),
    endsOn: null,
    isVoid: false,
    recordedByActionId: WorkforceIdValue.restore("personnel_action", testLiteralId("action:1")),
    recordedAt: 1,
    officialName: overrides.code,
    parentOrganizationUnitId: null,
    ...overrides,
  }
}

function snapshot(units: ReadonlyArray<OrganizationUnitPeriodValue>) {
  return {
    revision: 1,
    asOf: CalendarDateValue.restore("2026-06-01"),
    units,
  }
}

describe("OrganizationStructureValue", () => {
  test("期間で構成された単一rootの階層を受理する", () => {
    const units = [
      period({ organizationUnitId: rootId, code: "ROOT", kind: "COMPANY" }),
      period({
        organizationUnitId: divisionId,
        code: "DEV",
        kind: "DIVISION",
        parentOrganizationUnitId: rootId,
      }),
      period({
        organizationUnitId: teamId,
        code: "API",
        kind: "TEAM",
        parentOrganizationUnitId: divisionId,
      }),
    ]

    const value = snapshot(units)
    expect(OrganizationStructureValue.restore(value)).toBeInstanceOf(OrganizationStructureValue)
  })

  test("同じ時期の複数rootとcode重複を拒否する", () => {
    expect(
      OrganizationStructureValue.restore(
        snapshot([
          period({ organizationUnitId: rootId, code: "ROOT", kind: "COMPANY" }),
          period({ organizationUnitId: divisionId, code: "OTHER", kind: "COMPANY" }),
        ]),
      ),
    ).toEqual({
      code: "organization_unit_overlap",
      message: "company root periods overlap",
    })

    expect(
      OrganizationStructureValue.restore(
        snapshot([
          period({ organizationUnitId: rootId, code: "ROOT", kind: "COMPANY" }),
          period({
            organizationUnitId: divisionId,
            code: "DUPLICATE",
            kind: "DIVISION",
            parentOrganizationUnitId: rootId,
          }),
          period({
            organizationUnitId: teamId,
            code: "DUPLICATE",
            kind: "TEAM",
            parentOrganizationUnitId: rootId,
          }),
        ]),
      ),
    ).toEqual({
      code: "organization_code_overlap",
      message: "organization unit codes overlap",
    })
  })

  test("親の全期間に含まれない子を拒否する", () => {
    expect(
      OrganizationStructureValue.restore(
        snapshot([
          period({
            organizationUnitId: rootId,
            code: "ROOT",
            kind: "COMPANY",
            endsOn: CalendarDateValue.restore("2026-07-01"),
          }),
          period({
            organizationUnitId: divisionId,
            code: "DEV",
            kind: "DIVISION",
            parentOrganizationUnitId: rootId,
          }),
        ]),
      ),
    ).toEqual({
      code: "parent_not_active",
      message: "parent organization unit is not active for the full child period",
    })
  })

  test("期間の途中だけ発生する循環も拒否する", () => {
    expect(
      OrganizationStructureValue.restore(
        snapshot([
          period({ organizationUnitId: rootId, code: "ROOT", kind: "COMPANY" }),
          period({
            organizationUnitId: divisionId,
            code: "DEV",
            kind: "DIVISION",
            parentOrganizationUnitId: teamId,
          }),
          period({
            organizationUnitId: teamId,
            code: "API",
            kind: "TEAM",
            parentOrganizationUnitId: divisionId,
          }),
        ]),
      ),
    ).toEqual({
      code: "hierarchy_cycle",
      message: "organization hierarchy contains a cycle",
    })
  })

  test("void revisionは現行階層とactive IDに含めない", () => {
    const value = snapshot([
      period({ organizationUnitId: rootId, code: "ROOT", kind: "COMPANY" }),
      period({
        organizationUnitId: divisionId,
        code: "DEV",
        kind: "DIVISION",
        parentOrganizationUnitId: rootId,
        isVoid: true,
      }),
    ])

    const structure = OrganizationStructureValue.restore(value)
    expect(structure).toBeInstanceOf(OrganizationStructureValue)
    if (!(structure instanceof OrganizationStructureValue)) {
      return
    }
    expect(structure.activePeriods.map((unit) => unit.organizationUnitId)).toEqual([rootId])
  })
})
