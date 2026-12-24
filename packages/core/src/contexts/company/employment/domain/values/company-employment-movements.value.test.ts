import { expect, test } from "vitest"
import { CompanyEmploymentMovementsValue } from "@open-base/core/company/employment/domain/values/company-employment-movements.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type HistoricalEmployment = CompanyResourceDraft & Readonly<{ correctsRevision: number | null }>

function employment(id: string, startsOn: string, endsOn: string | null): HistoricalEmployment {
  return {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "employment",
    id,
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore(startsOn),
    effectiveTo: endsOn === null ? null : CalendarDateValue.restore(endsOn),
    attributes: {
      employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
      employmentType: "FULL_TIME",
      status: "ACTIVE",
    },
    correctsRevision: null,
  }
}
function count(histories: ReadonlyArray<ReadonlyArray<HistoricalEmployment>>) {
  return CompanyEmploymentMovementsValue.create({
    histories,
    from: "2026-05-16",
    through: "2026-06-15",
  })
}

test("両端の確定入退社を含め、過去と将来を除く", () => {
  expect(
    count([
      [employment("old", "2026-01-01", "2026-05-15")],
      [employment("recent", "2026-05-16", "2026-06-15")],
      [employment("future", "2026-06-16", null)],
    ]),
  ).toEqual({ joinCount: 1, retireCount: 1 })
})

test("重なった契約と隣接する契約更新は一つの在籍として数える", () => {
  const histories = [
    [employment("first", "2026-05-01", "2026-06-01")],
    [employment("parallel", "2026-05-20", "2026-06-10")],
    [employment("renewed", "2026-06-10", null)],
  ]
  expect(count(histories.toReversed())).toEqual({ joinCount: 0, retireCount: 0 })
})

test("空白を挟んだ再入社は別の在籍開始として数える", () => {
  expect(
    count([
      [employment("first", "2026-05-16", "2026-05-20")],
      [employment("rehire", "2026-06-01", null)],
    ]),
  ).toEqual({ joinCount: 2, retireCount: 1 })
})

test("休職・復職を入退社として数えない", () => {
  const initial = employment("one", "2026-05-01", null)
  expect(
    count([
      [
        initial,
        {
          ...initial,
          revision: 2,
          effectiveFrom: CalendarDateValue.restore("2026-06-01"),
          attributes: { ...initial.attributes, status: "ON_LEAVE" },
        },
        { ...initial, revision: 3, effectiveFrom: CalendarDateValue.restore("2026-06-10") },
      ],
    ]),
  ).toEqual({ joinCount: 0, retireCount: 0 })
})

test("遡及訂正と取消は最新の確定期間へ反映する", () => {
  const initial = employment("one", "2026-05-16", "2026-06-01")
  expect(
    count([
      [initial, { ...initial, revision: 2, effectiveTo: CalendarDateValue.restore("2026-06-20") }],
    ]),
  ).toEqual({ joinCount: 1, retireCount: 0 })
  expect(count([[initial, { ...initial, revision: 2, state: "void" }]])).toEqual({
    joinCount: 0,
    retireCount: 0,
  })
})

test("開始日を二回訂正した雇用は、最後の開始日だけを入社として数える", () => {
  const initial = employment("one", "2026-05-20", null)
  const versions = [
    initial,
    { ...initial, revision: 2, state: "void" as const, correctsRevision: 1 },
    {
      ...initial,
      revision: 3,
      effectiveFrom: CalendarDateValue.restore("2026-06-10"),
      correctsRevision: 1,
    },
    {
      ...initial,
      revision: 4,
      state: "void" as const,
      effectiveFrom: CalendarDateValue.restore("2026-06-10"),
      correctsRevision: 3,
    },
    {
      ...initial,
      revision: 5,
      effectiveFrom: CalendarDateValue.restore("2026-05-01"),
      correctsRevision: 3,
    },
  ]
  expect(count([versions.slice(0, 3)])).toEqual({ joinCount: 1, retireCount: 0 })
  expect(count([versions])).toEqual({ joinCount: 0, retireCount: 0 })
})

test("異なる従業員の在籍を併合しない", () => {
  const initial = employment("one", "2026-06-01", null)
  expect(
    count([
      [initial],
      [
        {
          ...initial,
          id: "two",
          attributes: { ...initial.attributes, employeeId: "25f122cd-8f0d-49c7-b106-1cd4fdc7bad6" },
        },
      ],
    ]),
  ).toEqual({ joinCount: 2, retireCount: 0 })
})

test("不正な期間と欠けたrevisionを拒否する", () => {
  expect(
    CompanyEmploymentMovementsValue.create({
      histories: [],
      from: "2026-06-15",
      through: "2026-06-01",
    }),
  ).toBeInstanceOf(Error)
  expect(count([[{ ...employment("one", "2026-06-01", null), revision: 2 }]])).toBeInstanceOf(Error)
})

test("半開期間の終了境界ではなく最終在籍日を退職日として数える", () => {
  expect(count([[employment("before", "2026-01-01", "2026-05-16")]])).toEqual({
    joinCount: 0,
    retireCount: 0,
  })
  expect(count([[employment("last", "2026-01-01", "2026-06-16")]])).toEqual({
    joinCount: 0,
    retireCount: 1,
  })
})
