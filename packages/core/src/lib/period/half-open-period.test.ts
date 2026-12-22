import { describe, expect, test } from "vitest"
import { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"

describe("half-open period", () => {
  test("includes the start date and excludes the end date", () => {
    const period = { startsOn: "2026-04-01", endsOn: "2026-05-01" }
    expect(new HalfOpenPeriod(period).containsDate("2026-04-01")).toBe(true)
    expect(new HalfOpenPeriod(period).containsDate("2026-04-30")).toBe(true)
    expect(new HalfOpenPeriod(period).containsDate("2026-05-01")).toBe(false)
    expect(new HalfOpenPeriod(period).containsDate("2026-03-31")).toBe(false)
  })

  test("treats a null end as open ended", () => {
    expect(
      new HalfOpenPeriod({ startsOn: "2026-04-01", endsOn: null }).containsDate("2999-12-31"),
    ).toBe(true)
  })

  test("does not treat a shared boundary as an overlap", () => {
    const left = { startsOn: "2026-04-01", endsOn: "2026-05-01" }
    const right = { startsOn: "2026-05-01", endsOn: null }
    expect(new HalfOpenPeriod(left).overlaps(right)).toBe(false)
    expect(new HalfOpenPeriod(left).overlaps({ startsOn: "2026-04-30", endsOn: null })).toBe(true)
    expect(HalfOpenPeriod.haveOverlap([left, right])).toBe(false)
    expect(
      HalfOpenPeriod.haveOverlap([left, right, { startsOn: "2026-01-01", endsOn: "2026-04-02" }]),
    ).toBe(true)
  })

  test("requires an open-ended inner period to sit in an open-ended outer period", () => {
    const outer = { startsOn: "2026-04-01", endsOn: "2027-04-01" }
    expect(
      new HalfOpenPeriod(outer).contains({ startsOn: "2026-04-01", endsOn: "2027-04-01" }),
    ).toBe(true)
    expect(new HalfOpenPeriod(outer).contains({ startsOn: "2026-04-01", endsOn: null })).toBe(false)
    expect(new HalfOpenPeriod({ startsOn: "2026-04-01", endsOn: null }).contains(outer)).toBe(true)
    expect(
      new HalfOpenPeriod(outer).contains({ startsOn: "2026-03-31", endsOn: "2026-05-01" }),
    ).toBe(false)
  })
})

function period(startsOn: string, endsOn: string | null) {
  return {
    startsOn,
    endsOn,
  }
}
describe("連続した期間による包含", () => {
  test("隣接する期間をつなぎ、先の終了日がない期間まで覆う", () => {
    expect(
      new HalfOpenPeriod(period("2026-01-15", null)).isCoveredBy([
        period("2026-02-01", null),
        period("2026-01-01", "2026-02-01"),
      ]),
    ).toBe(true)
  })
  test("一日の空白を後続の期間で隠さない", () => {
    expect(
      new HalfOpenPeriod(period("2026-01-15", null)).isCoveredBy([
        period("2026-01-01", "2026-02-01"),
        period("2026-02-02", null),
      ]),
    ).toBe(false)
  })
  test("重なる期間があっても最も先まで確認できた終了日を維持する", () => {
    expect(
      new HalfOpenPeriod(period("2026-01-01", null)).isCoveredBy([
        period("2026-01-01", "2026-06-01"),
        period("2026-02-01", "2026-03-01"),
        period("2026-06-01", null),
      ]),
    ).toBe(true)
  })
  test("終了日の境界は覆えるが、それより先は覆わない", () => {
    const source = [period("2026-01-01", "2026-02-01")]
    expect(new HalfOpenPeriod(period("2026-01-15", "2026-02-01")).isCoveredBy(source)).toBe(true)
    expect(new HalfOpenPeriod(period("2026-01-15", "2026-02-02")).isCoveredBy(source)).toBe(false)
    expect(new HalfOpenPeriod(period("2026-01-15", null)).isCoveredBy(source)).toBe(false)
  })
  test("開始前の空白、空の履歴、空区間を拒否する", () => {
    expect(
      new HalfOpenPeriod(period("2026-01-01", null)).isCoveredBy([period("2026-02-01", null)]),
    ).toBe(false)
    expect(new HalfOpenPeriod(period("2026-01-01", "2026-02-01")).isCoveredBy([])).toBe(false)
    expect(
      new HalfOpenPeriod(period("2026-02-01", "2026-02-01")).isCoveredBy([
        period("2026-01-01", null),
      ]),
    ).toBe(false)
  })
})
