import { expect, test } from "vitest"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import {
  affiliationOf,
  roleOf,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

const valid = (value: unknown) => {
  try {
    return Reflect.construct(AffiliationChangeValue, [value]) instanceof AffiliationChangeValue
  } catch {
    return false
  }
}

test("所属の終了日と終わり方は一緒に記録し、終了日は開始日より後にする", () => {
  expect(valid(affiliationOf())).toBe(true)
  expect(valid(affiliationOf({ ends_on: "2027-10-01" }))).toBe(false)
  expect(valid(affiliationOf({ ending: { type: "left" } }))).toBe(false)
  expect(valid(affiliationOf({ ends_on: "2027-10-01", ending: { type: "left" } }))).toBe(true)
  expect(valid(affiliationOf({ ends_on: "2027-04-01", ending: { type: "unknown" } }))).toBe(false)
})

test("異動の次の所属に自分自身を指せない", () => {
  const affiliation = affiliationOf({ ends_on: "2027-10-01" })
  expect(valid({ ...affiliation, ending: { type: "transferred", next_id: affiliation.id } })).toBe(
    false,
  )
  expect(
    valid({
      ...affiliation,
      ending: { type: "transferred", next_id: affiliationOf().id },
    }),
  ).toBe(true)
})

test("決裁の役割と根拠は決めた語彙だけを受け取る", () => {
  const role = roleOf(affiliationOf().id)
  const change = (extra: object) =>
    Reflect.construct(AffiliationRoleChangeValue, [{ ...role, ...extra }])
  expect(change({})).toBeInstanceOf(AffiliationRoleChangeValue)
  expect(() => change({ role: "owner" })).toThrow()
  expect(() => change({ evidence: "rumor" })).toThrow()
})
