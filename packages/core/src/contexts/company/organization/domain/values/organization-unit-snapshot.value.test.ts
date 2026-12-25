import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"

const startsOn = CalendarDateValue.restore("2027-04-01")
const endsOn = CalendarDateValue.restore("2027-05-01")

function unitOf(props: Readonly<{ code: string; kind?: "COMPANY"; endsOn?: null }>) {
  return new OrganizationUnitPeriodValue({
    organizationUnitId: WorkforceIdValue.restore("organization_unit", crypto.randomUUID()),
    periodId: WorkforceIdValue.restore("period", crypto.randomUUID()),
    revision: 1,
    startsOn,
    endsOn: props.endsOn === null ? null : endsOn,
    code: props.code,
    officialName: props.code,
    kind: props.kind ?? "DEPARTMENT",
    parentOrganizationUnitId: null,
  })
}

test("組織は開始日に有効になり、終了日には該当しない", () => {
  const unit = unitOf({ code: "A" })
  const open = unitOf({ code: "B", endsOn: null })
  const snapshot = new OrganizationUnitSnapshotValue({
    companyRevision: 1,
    revision: 1,
    units: [unit, open],
  })

  expect(
    snapshot.findActiveOn(unit.organizationUnitId, CalendarDateValue.restore("2027-03-31")),
  ).toBeUndefined()
  expect(snapshot.findActiveOn(unit.organizationUnitId, startsOn)).toBe(unit)
  expect(snapshot.findActiveOn(unit.organizationUnitId, endsOn)).toBeUndefined()
  expect(snapshot.findActiveOn(open.organizationUnitId, endsOn)).toBe(open)
  expect(snapshot.findActiveOn(crypto.randomUUID(), startsOn)).toBeUndefined()
})

test("親を省けば最上位の組織になり、最上位の組織は変える対象にならない", () => {
  const root = unitOf({ code: "ROOT", kind: "COMPANY", endsOn: null })
  const unit = unitOf({ code: "A", endsOn: null })
  const snapshot = new OrganizationUnitSnapshotValue({
    companyRevision: 1,
    revision: 1,
    units: [root, unit],
  })

  expect(snapshot.findParentOn(null, startsOn)).toBe(root)
  expect(snapshot.findParentOn("A", startsOn)).toBe(unit)
  expect(snapshot.findDepartmentOn("A", startsOn)).toBe(unit)
  expect(snapshot.findDepartmentOn("ROOT", startsOn)).toBeUndefined()
})
