import { expect, test } from "vitest"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"

const calendarOf = (extra: Partial<ConstructorParameters<typeof CompanyCalendarChangeValue>[0]>) =>
  new CompanyCalendarChangeValue({
    id: "00000000-0000-4000-8000-00000000000a",
    expected_revision: 0,
    year: 2027,
    closed_weekdays: [0, 6],
    days: [],
    ...extra,
  })

test("閉じる曜日を除き、日付で挙げた日は曜日より先に見て、両端を含めて早い順に返す", () => {
  // 2027年1月2日は土曜、3日は日曜。
  const calendar = calendarOf({
    days: [
      { date: "2027-01-09", kind: "open", name: "Stock check" },
      { date: "2027-01-03", kind: "closed", name: "Sunday holiday" },
      { date: "2027-01-01", kind: "closed", name: "New year holiday" },
    ],
  })
  expect(calendar.openDatesBetween("2027-01-01", "2027-01-11")).toEqual([
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
    "2027-01-09",
    "2027-01-11",
  ])
  expect(calendar.openDatesBetween("2027-01-09", "2027-01-09")).toEqual(["2027-01-09"])
  expect(calendar.openDatesBetween("2027-01-01", "2027-01-03")).toEqual([])
})

test("この年の日だけを、うるう日と年末まで返す", () => {
  expect(calendarOf({}).openDatesBetween("2026-12-28", "2028-01-31")).toHaveLength(261)
  expect(
    calendarOf({ year: 2028, closed_weekdays: [] }).openDatesBetween("2028-02-28", "2028-03-01"),
  ).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"])
  for (const [year, first, last] of [
    [1, "0001-01-01", "0001-12-31"],
    [9999, "9999-01-01", "9999-12-31"],
  ] as const) {
    const dates = calendarOf({ year, closed_weekdays: [] }).openDatesBetween(first, last)
    expect([dates[0], dates.at(-1), dates.length]).toEqual([first, last, 365])
  }
})

test("曜日か日付の重なりと、年の外の日を断る", () => {
  const day = { date: "2027-05-03", kind: "closed", name: "Holiday" } as const
  expect(calendarOf({ days: [day] }).days).toEqual([day])
  for (const extra of [
    { closed_weekdays: [0, 0] },
    { closed_weekdays: [7] },
    { days: [day, { ...day, kind: "open" as const }] },
    { days: [{ ...day, date: "2028-05-03" }] },
    { days: [{ ...day, date: "2027-02-29" }] },
    { days: [{ ...day, name: " " }] },
    { year: 10000 },
  ]) {
    expect(() => calendarOf(extra)).toThrow()
  }
})
