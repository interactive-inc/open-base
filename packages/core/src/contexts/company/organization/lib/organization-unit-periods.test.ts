import { expect, test } from "vitest"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { organizationUnitPeriods } from "@open-base/core/company/organization/lib/organization-unit-periods"
import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/lib/organization-unit"

test("組織は開始日に有効になり、終了日と取消済みの期間には該当しない", () => {
  const id = restoreWorkforceId("organization_unit", crypto.randomUUID())
  const period: OrganizationUnitPeriod = {
    organizationUnitId: id,
    periodId: restoreWorkforceId("period", crypto.randomUUID()),
    recordedByActionId: restoreWorkforceId("personnel_action", crypto.randomUUID()),
    revision: 1,
    recordedAt: 0,
    isVoid: false,
    startsOn: CalendarDateValue.restore("2027-04-01"),
    endsOn: CalendarDateValue.restore("2027-05-01"),
    code: "A",
    officialName: "業務部",
    kind: "DEPARTMENT",
    parentOrganizationUnitId: null,
  }
  const end = CalendarDateValue.restore("2027-05-01")
  expect(
    organizationUnitPeriods.findActiveOrganizationUnitOn(
      [period],
      id,
      CalendarDateValue.restore("2027-03-31"),
    ),
  ).toBeUndefined()
  expect(organizationUnitPeriods.findActiveOrganizationUnitOn([period], id, period.startsOn)).toBe(
    period,
  )
  expect(organizationUnitPeriods.findActiveOrganizationUnitOn([period], id, end)).toBeUndefined()
  expect(
    organizationUnitPeriods.findActiveOrganizationUnitOn(
      [{ ...period, isVoid: true }],
      id,
      period.startsOn,
    ),
  ).toBeUndefined()
  expect(
    organizationUnitPeriods.findActiveOrganizationUnitOn(
      [period],
      crypto.randomUUID(),
      period.startsOn,
    ),
  ).toBeUndefined()
  expect(
    organizationUnitPeriods.findActiveOrganizationUnitOn([{ ...period, endsOn: null }], id, end),
  ).toBeDefined()
})
