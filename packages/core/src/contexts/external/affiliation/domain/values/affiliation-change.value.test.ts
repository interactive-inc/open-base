import { expect, test } from "vitest"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import {
  affiliationOf,
  departmentId,
  roleOf,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

const valid = (value: unknown) => {
  try {
    return Reflect.construct(AffiliationChangeValue, [value]) instanceof AffiliationChangeValue
  } catch {
    return false
  }
}

test("終了日には終わり方が要り、終わった日が分からない退職と不明は、終了日を null にできる", () => {
  expect(valid(affiliationOf())).toBe(true)
  expect(valid(affiliationOf({ ends_on: "2027-10-01" }))).toBe(false)
  expect(valid(affiliationOf({ ending: { type: "left" } }))).toBe(true)
  expect(valid(affiliationOf({ starts_on: null, ending: { type: "unknown" } }))).toBe(true)
  expect(valid(affiliationOf({ ending: { type: "transferred", next_id: departmentId } }))).toBe(
    false,
  )
  expect(valid(affiliationOf({ ends_on: "2027-10-01", ending: { type: "left" } }))).toBe(true)
  expect(valid(affiliationOf({ ends_on: "2027-04-01", ending: { type: "unknown" } }))).toBe(false)
})

test("開始日は分からなければ null にでき、部署を指す所属では要る", () => {
  expect(new AffiliationChangeValue(affiliationOf({ starts_on: null })).starts_on).toBeNull()
  expect(
    valid(affiliationOf({ starts_on: null, ends_on: "2027-10-01", ending: { type: "left" } })),
  ).toBe(true)
  // 終了日と終わり方を一緒に記録する決まりは、開始日が無くても同じ。
  expect(valid(affiliationOf({ starts_on: null, ends_on: "2027-10-01" }))).toBe(false)
  expect(valid(affiliationOf({ starts_on: null, department_id: departmentId }))).toBe(false)
  expect(
    valid(affiliationOf({ starts_on: null, department_id: departmentId, status: "voided" })),
  ).toBe(false)
  // 省くことと空の文字は、分からないこととみなさない。
  expect(valid({ ...affiliationOf(), starts_on: undefined })).toBe(false)
  expect(valid(affiliationOf({ starts_on: "" }))).toBe(false)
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

test("部署の名前は、登録した部署を指さないときだけ持てる", () => {
  expect(new AffiliationChangeValue(affiliationOf()).department_name).toBeUndefined()
  expect(valid(affiliationOf({ department_name: "Sales Planning" }))).toBe(true)
  expect(valid(affiliationOf({ department_name: " " }))).toBe(false)
  expect(valid(affiliationOf({ department_id: departmentId, department_name: null }))).toBe(true)
  expect(valid(affiliationOf({ department_id: departmentId, department_name: "Sales" }))).toBe(
    false,
  )
})
