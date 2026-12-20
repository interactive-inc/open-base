import { expect, test } from "vitest"
import {
  checkPersonAffiliations,
  isWithinDepartment,
} from "@open-base/core/external/affiliation/domain/policies/check-affiliation-periods.policy"
import {
  affiliationOf,
  departmentId,
  nextId,
} from "@open-base/core/external/affiliation/domain/affiliation.test-support"

test("同じ人物、組織、部署の有効な所属の期間は重ねず、半開区間の境目は重ならない", () => {
  const current = affiliationOf({ ends_on: "2027-10-01", ending: { type: "left" } })
  expect(checkPersonAffiliations(affiliationOf({ starts_on: "2027-09-01" }), [current])).toBe(
    "affiliation_overlap",
  )
  expect(checkPersonAffiliations(affiliationOf({ starts_on: "2027-10-01" }), [current])).toBeNull()
  expect(
    checkPersonAffiliations(affiliationOf({ starts_on: "2027-09-01" }), [
      { ...current, status: "voided" },
    ]),
  ).toBeNull()
})

test("別の組織や部署の所属は兼任として重ねられ、自分の前の版とは比べない", () => {
  const current = affiliationOf()
  expect(
    checkPersonAffiliations(affiliationOf({ organization_id: nextId() }), [current]),
  ).toBeNull()
  expect(
    checkPersonAffiliations(affiliationOf({ department_id: departmentId }), [current]),
  ).toBeNull()
  const retitled: typeof current = { ...current, title: "Director" }
  expect(checkPersonAffiliations(retitled, [current])).toBeNull()
})

test("異動の次の所属は、同じ人物と組織の有効な所属で、終了日に始まるものに限る", () => {
  const next = affiliationOf({ starts_on: "2027-10-01", department_id: departmentId })
  const moved = (next_id: string, ends_on = "2027-10-01") =>
    affiliationOf({ ends_on, ending: { type: "transferred", next_id } })
  expect(checkPersonAffiliations(moved(next.id), [next])).toBeNull()
  expect(checkPersonAffiliations(moved(next.id, "2027-09-01"), [next])).toBe(
    "affiliation_transfer_target_invalid",
  )
  expect(checkPersonAffiliations(moved(nextId()), [next])).toBe(
    "affiliation_transfer_target_invalid",
  )
  expect(checkPersonAffiliations(moved(next.id), [{ ...next, organization_id: nextId() }])).toBe(
    "affiliation_transfer_target_invalid",
  )
  expect(checkPersonAffiliations(moved(next.id), [{ ...next, status: "voided" }])).toBe(
    "affiliation_transfer_target_invalid",
  )
})

test("取り消す所属は期間を確かめない", () => {
  const current = affiliationOf()
  expect(checkPersonAffiliations(affiliationOf({ status: "voided" }), [current])).toBeNull()
})

test("部署を指す所属は、部署が存在した期間に隙間なく含まれる", () => {
  const periods = [
    { startsOn: "2027-04-01", endsOn: "2028-04-01" },
    { startsOn: "2028-04-01", endsOn: null },
  ]
  expect(isWithinDepartment(affiliationOf(), periods)).toBe(true)
  expect(isWithinDepartment(affiliationOf({ starts_on: "2027-03-01" }), periods)).toBe(false)
  expect(
    isWithinDepartment(affiliationOf(), [{ startsOn: "2027-04-01", endsOn: "2028-04-01" }]),
  ).toBe(false)
  expect(
    isWithinDepartment(affiliationOf({ ends_on: "2028-04-01", ending: { type: "left" } }), [
      { startsOn: "2027-04-01", endsOn: "2028-04-01" },
    ]),
  ).toBe(true)
})
