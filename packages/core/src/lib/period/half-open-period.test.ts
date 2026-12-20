import { describe, expect, test } from "vitest"
import {
  periodContainsDate,
  periodContainsPeriod,
  periodsHaveOverlap,
  periodsOverlap,
} from "@open-base/core/lib/period/half-open-period"

describe("half-open period", () => {
  test("includes the start date and excludes the end date", () => {
    const period = { startsOn: "2026-04-01", endsOn: "2026-05-01" }
    expect(periodContainsDate(period, "2026-04-01")).toBe(true)
    expect(periodContainsDate(period, "2026-04-30")).toBe(true)
    expect(periodContainsDate(period, "2026-05-01")).toBe(false)
    expect(periodContainsDate(period, "2026-03-31")).toBe(false)
  })

  test("treats a null end as open ended", () => {
    expect(periodContainsDate({ startsOn: "2026-04-01", endsOn: null }, "2999-12-31")).toBe(true)
  })

  test("does not treat a shared boundary as an overlap", () => {
    const left = { startsOn: "2026-04-01", endsOn: "2026-05-01" }
    const right = { startsOn: "2026-05-01", endsOn: null }
    expect(periodsOverlap(left, right)).toBe(false)
    expect(periodsOverlap(left, { startsOn: "2026-04-30", endsOn: null })).toBe(true)
    expect(periodsHaveOverlap([left, right])).toBe(false)
    expect(
      periodsHaveOverlap([left, right, { startsOn: "2026-01-01", endsOn: "2026-04-02" }]),
    ).toBe(true)
  })

  test("requires an open-ended inner period to sit in an open-ended outer period", () => {
    const outer = { startsOn: "2026-04-01", endsOn: "2027-04-01" }
    expect(periodContainsPeriod(outer, { startsOn: "2026-04-01", endsOn: "2027-04-01" })).toBe(true)
    expect(periodContainsPeriod(outer, { startsOn: "2026-04-01", endsOn: null })).toBe(false)
    expect(periodContainsPeriod({ startsOn: "2026-04-01", endsOn: null }, outer)).toBe(true)
    expect(periodContainsPeriod(outer, { startsOn: "2026-03-31", endsOn: "2026-05-01" })).toBe(
      false,
    )
  })
})
