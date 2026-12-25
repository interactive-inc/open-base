import { ConflictError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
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

test("開始日が分からない所属は、始まりの無い期間として重なりを確かめる", () => {
  const check = (
    candidate: ReturnType<typeof affiliationOf>,
    other: ReturnType<typeof affiliationOf>,
  ) => checkAffiliationPeriodsService.checkPersonAffiliations(candidate, [other])
  const left = { type: "left" } as const
  const unknownStart = affiliationOf({ starts_on: null })
  const endedUnknownStart = affiliationOf({ starts_on: null, ends_on: "2027-10-01", ending: left })
  const ended = affiliationOf({ ends_on: "2027-10-01", ending: left })
  // 続いている所属は、終わった所属とも、始まりの分からない所属とも重なる。
  for (const other of [ended, affiliationOf(), affiliationOf({ starts_on: null })]) {
    expect(check(unknownStart, other)).toMatchObject({ code: "affiliation_overlap" })
    expect(check(other, unknownStart)).toMatchObject({ code: "affiliation_overlap" })
  }
  // 終わった所属は、終了日より前に始まる所属とだけ重なる。
  expect(check(endedUnknownStart, affiliationOf({ starts_on: "2027-09-30" }))).toMatchObject({
    code: "affiliation_overlap",
  })
  const next = affiliationOf({ starts_on: "2027-10-01" })
  expect(check(endedUnknownStart, next)).toBeNull()
  expect(check(next, endedUnknownStart)).toBeNull()
  // 部署を指す所属とは、別の所属として並べられる。
  expect(check(unknownStart, affiliationOf({ department_id: departmentId }))).toBeNull()
})

test("終わった日が分からない所属は、同じ所へ戻った後の所属とも重なりとみなさない", () => {
  const over = affiliationOf({ ends_on: null, ending: { type: "left" } })
  for (const other of [
    affiliationOf(),
    affiliationOf({ starts_on: null }),
    affiliationOf({ starts_on: "2029-04-01" }),
    affiliationOf({ ends_on: null, ending: { type: "unknown" } }),
  ]) {
    expect(checkAffiliationPeriodsService.checkPersonAffiliations(over, [other])).toBeNull()
    expect(checkAffiliationPeriodsService.checkPersonAffiliations(other, [over])).toBeNull()
  }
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
  // 始まりが分からない所属は、終了日に始まったと確かめられない。
  const unknownStart = affiliationOf({ organization_id: next.organization_id, starts_on: null })
  expect(
    checkAffiliationPeriodsService.checkPersonAffiliations(
      { ...moved(unknownStart.id), department_id: departmentId },
      [unknownStart],
    ),
  ).toMatchObject({ code: "affiliation_transfer_target_invalid" })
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
  expect(
    checkAffiliationPeriodsService.isWithinDepartment(affiliationOf({ starts_on: null }), periods),
  ).toBe(false)
  // 終わった日が分からなければ、始まった日に部署があったことだけを確かめる。
  const over = affiliationOf({ ends_on: null, ending: { type: "left" } })
  const closed = [new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: "2028-04-01" })]
  expect(checkAffiliationPeriodsService.isWithinDepartment(over, closed)).toBe(true)
  expect(
    checkAffiliationPeriodsService.isWithinDepartment({ ...over, starts_on: "2028-04-01" }, closed),
  ).toBe(false)
})
