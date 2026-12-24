import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"

/** 雇用の版。`corrects` を書くと、その版の訂正として並べる。 */
type Entry = Readonly<{ on: string; to?: string; state?: "active" | "void"; corrects?: number }>

function periodsOf(entries: ReadonlyArray<Entry>, id = "employment:first") {
  const versions = entries.map((entry, index) => ({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "employment" as const,
    id,
    revision: index + 1,
    state: entry.state ?? "active",
    effectiveFrom: CalendarDateValue.restore(entry.on),
    effectiveTo: entry.to === undefined ? null : CalendarDateValue.restore(entry.to),
  }))

  const corrections = entries.flatMap((entry, index) =>
    entry.corrects === undefined
      ? []
      : [
          {
            type: "employment" as const,
            id,
            revision: index + 1,
            correctsRevision: entry.corrects,
          },
        ],
  )

  return { versions, corrections }
}

function readPeriods(entries: ReadonlyArray<Entry>) {
  return CompanyResourceEffectivePeriodsValue.create(periodsOf(entries)).periods.map(
    (period) => [period.version.revision, period.startsOn, period.endsOn] as const,
  )
}

test("同じ発効日では最も新しい版を採り、次の発効日で前の期間を閉じる", () => {
  expect(
    readPeriods([
      { on: "2025-01-01" },
      { on: "2025-06-01", to: "2025-09-01" },
      { on: "2025-01-01" },
    ]),
  ).toEqual([
    [3, "2025-01-01", "2025-06-01"],
    [2, "2025-06-01", "2025-09-01"],
  ])
})

test("取消は前の期間を閉じ、取消より前の期間は残す", () => {
  expect(readPeriods([{ on: "2025-01-01" }, { on: "2026-01-01", state: "void" }])).toEqual([
    [1, "2025-01-01", "2026-01-01"],
  ])
  expect(
    readPeriods([
      { on: "2025-01-01", to: "2025-03-01" },
      { on: "2026-01-01", state: "void" },
    ]),
  ).toEqual([[1, "2025-01-01", "2025-03-01"]])
})

test("開始を後ろへ直すと、直す前の期間を残さない", () => {
  expect(readPeriods([{ on: "2025-04-01" }, { on: "2025-05-01", corrects: 1 }])).toEqual([
    [2, "2025-05-01", null],
  ])
  expect(
    readPeriods([
      { on: "2025-04-01" },
      { on: "2025-04-01", to: "2025-05-01", state: "void", corrects: 1 },
      { on: "2025-05-01", corrects: 1 },
    ]),
  ).toEqual([[3, "2025-05-01", null]])
})

test("開始を後ろへ、次に元の日より前へ直しても、期間に空白を作らない", () => {
  expect(
    readPeriods([
      { on: "2025-04-01" },
      { on: "2025-04-01", to: "2025-05-01", state: "void", corrects: 1 },
      { on: "2025-05-01", corrects: 1 },
      { on: "2025-03-01", to: "2025-05-01", corrects: 3 },
      { on: "2025-05-01", corrects: 3 },
    ]),
  ).toEqual([
    [4, "2025-03-01", "2025-05-01"],
    [5, "2025-05-01", null],
  ])
})

test("訂正した版が並びに無ければ、その訂正を当てはめない", () => {
  const history = periodsOf([{ on: "2025-04-01" }, { on: "2025-05-01", corrects: 1 }])

  expect(
    CompanyResourceEffectivePeriodsValue.create({
      versions: history.versions.slice(0, 1),
      corrections: history.corrections,
    }).periods.map((period) => period.startsOn),
  ).toEqual(["2025-04-01"])
})

test("別の記録の訂正を混ぜず、有効な版を記録ごとに発効日の順で並べる", () => {
  const first = periodsOf([
    { on: "2025-04-01" },
    { on: "2026-01-01", state: "void" },
    { on: "2025-02-01", corrects: 1 },
  ])
  const second = periodsOf([{ on: "2025-04-01" }], "employment:second")

  const effective = CompanyResourceEffectivePeriodsValue.create({
    versions: [...first.versions, ...second.versions],
    corrections: first.corrections,
  })

  expect(effective.versions.map((version) => [version.id, version.revision])).toEqual([
    ["employment:first", 3],
    ["employment:first", 2],
    ["employment:second", 1],
  ])
  expect(effective.periods.map((period) => [period.version.id, period.endsOn])).toEqual([
    ["employment:first", "2026-01-01"],
    ["employment:second", null],
  ])
})
