import { ConflictError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import { expect, test } from "vitest"
import { CheckAffiliationPeriodsService } from "@open-base/core/external/affiliation/domain/services/check-affiliation-periods.service"
import {
  affiliationOf,
  departmentId,
  nextId,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

const checkAffiliationPeriodsService = new CheckAffiliationPeriodsService()

test("同じ人物、組織、部署の有効な所属の期間は重ねず、半開区間の境目は重ならない", () => {
  const current = affiliationOf({ ends_on: "2027-10-01", ending: { type: "left" } })
  const affiliationOverlap = checkAffiliationPeriodsService.checkPersonAffiliations(
    affiliationOf({ starts_on: "2027-09-01" }),
    [current],
  )
  expect(affiliationOverlap).toBeInstanceOf(ConflictError)
  expect(affiliationOverlap).toMatchObject({ code: "affiliation_overlap" })
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(
      affiliationOf({ starts_on: "2027-10-01" }),
      [current],
    ),
  ).toBeNull()
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(
      affiliationOf({ starts_on: "2027-09-01" }),
      [{ ...current, status: "voided" }],
    ),
  ).toBeNull()
})

test("別の組織や部署の所属は兼任として重ねられ、自分の前の版とは比べない", () => {
  const current = affiliationOf()
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(
      affiliationOf({ organization_id: nextId() }),
      [current],
    ),
  ).toBeNull()
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(
      affiliationOf({ department_id: departmentId }),
      [current],
    ),
  ).toBeNull()
  const retitled: typeof current = { ...current, title: "Director" }
  expect(checkAffiliationPeriodsService.checkPersonAffiliations(retitled, [current])).toBeNull()
})

test("異動の次の所属は、同じ人物と組織の有効な所属で、終了日に始まるものに限る", () => {
  const next = affiliationOf({ starts_on: "2027-10-01", department_id: departmentId })
  const moved = (next_id: string, ends_on = "2027-10-01") =>
    affiliationOf({ ends_on, ending: { type: "transferred", next_id } })
  expect(checkAffiliationPeriodsService.checkPersonAffiliations(moved(next.id), [next])).toBeNull()
  const affiliationTransferTargetInvalid = checkAffiliationPeriodsService.checkPersonAffiliations(
    moved(next.id, "2027-09-01"),
    [next],
  )
  expect(affiliationTransferTargetInvalid).toBeInstanceOf(ConflictError)
  expect(affiliationTransferTargetInvalid).toMatchObject({
    code: "affiliation_transfer_target_invalid",
  })
  const affiliationTransferTargetInvalid2 = checkAffiliationPeriodsService.checkPersonAffiliations(
    moved(nextId()),
    [next],
  )
  expect(affiliationTransferTargetInvalid2).toBeInstanceOf(ConflictError)
  expect(affiliationTransferTargetInvalid2).toMatchObject({
    code: "affiliation_transfer_target_invalid",
  })
  const affiliationTransferTargetInvalid3 = checkAffiliationPeriodsService.checkPersonAffiliations(
    moved(next.id),
    [{ ...next, organization_id: nextId() }],
  )
  expect(affiliationTransferTargetInvalid3).toBeInstanceOf(ConflictError)
  expect(affiliationTransferTargetInvalid3).toMatchObject({
    code: "affiliation_transfer_target_invalid",
  })
  const affiliationTransferTargetInvalid4 = checkAffiliationPeriodsService.checkPersonAffiliations(
    moved(next.id),
    [{ ...next, status: "voided" }],
  )
  expect(affiliationTransferTargetInvalid4).toBeInstanceOf(ConflictError)
  expect(affiliationTransferTargetInvalid4).toMatchObject({
    code: "affiliation_transfer_target_invalid",
  })
})

test("取り消す所属は期間を確かめない", () => {
  const current = affiliationOf()
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(affiliationOf({ status: "voided" }), [
      current,
    ]),
  ).toBeNull()
})

test("部署を指す所属は、部署が存在した期間に隙間なく含まれる", () => {
  const periods = [
    new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: "2028-04-01" }),
    new HalfOpenPeriod({ startsOn: "2028-04-01", endsOn: null }),
  ]
  expect(checkAffiliationPeriodsService.isWithinDepartment(affiliationOf(), periods)).toBe(true)
  expect(
    checkAffiliationPeriodsService.isWithinDepartment(
      affiliationOf({ starts_on: "2027-03-01" }),
      periods,
    ),
  ).toBe(false)
  expect(
    checkAffiliationPeriodsService.isWithinDepartment(affiliationOf(), [
      new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: "2028-04-01" }),
    ]),
  ).toBe(false)
  expect(
    checkAffiliationPeriodsService.isWithinDepartment(
      affiliationOf({ ends_on: "2028-04-01", ending: { type: "left" } }),
      [new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: "2028-04-01" })],
    ),
  ).toBe(true)
})
