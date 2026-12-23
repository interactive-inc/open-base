import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { InvalidOrganizationUnitProjectionError } from "@open-base/core/company/organization/domain/errors"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"

test("組織は開始日に有効になり、終了日と取消済みの期間には該当しない", () => {
  const id = WorkforceIdValue.restore("organization_unit", crypto.randomUUID())
  const period: OrganizationUnitPeriodValue = {
    organizationUnitId: id,
    periodId: WorkforceIdValue.restore("period", crypto.randomUUID()),
    recordedByActionId: WorkforceIdValue.restore("personnel_action", crypto.randomUUID()),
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
  const snapshotOf = (unit: OrganizationUnitPeriodValue) =>
    new OrganizationUnitSnapshotValue({ revision: 1, asOf: end, units: [unit] })
  const snapshot = snapshotOf(period)

  expect(snapshot.findActiveOn(id, CalendarDateValue.restore("2027-03-31"))).toBeUndefined()
  expect(snapshot.findActiveOn(id, period.startsOn)).toBe(period)
  expect(snapshot.findActiveOn(id, end)).toBeUndefined()
  expect(snapshotOf({ ...period, isVoid: true }).findActiveOn(id, period.startsOn)).toBeUndefined()
  expect(snapshot.findActiveOn(crypto.randomUUID(), period.startsOn)).toBeUndefined()
  expect(snapshotOf({ ...period, endsOn: null }).findActiveOn(id, end)).toBeDefined()
})

const recorded = {
  periodId: crypto.randomUUID(),
  revision: 1,
  organizationUnitId: crypto.randomUUID(),
  code: "A",
  officialName: "旧名称",
  kind: "COMPANY",
  parentOrganizationUnitId: null,
  startsOn: "2026-01-01",
  endsOn: null,
  isVoid: false,
  recordedByActionId: crypto.randomUUID(),
  recordedAt: 1,
}

test("遅れて届いた旧版が期間の訂正を上書きしない", () => {
  const revised = { ...recorded, revision: 2, officialName: "新名称", recordedAt: new Date(2) }

  for (const history of [
    [recorded, revised],
    [revised, recorded],
  ]) {
    const snapshot = OrganizationUnitSnapshotValue.restore({
      history,
      asOf: "2026-02-01",
      revision: 2,
    })
    expect(snapshot.units.map((item) => [item.officialName, item.recordedAt])).toEqual([
      ["新名称", 2],
    ])
  }
})

test("未知の分類を持つ組織単位は読み取らない", () => {
  expect(() =>
    OrganizationUnitSnapshotValue.restore({
      history: [{ ...recorded, kind: "UNKNOWN" }],
      asOf: "2026-02-01",
      revision: 1,
    }),
  ).toThrow(InvalidOrganizationUnitProjectionError)
})
