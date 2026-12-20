import { expect, test } from "vitest"
import {
  fiscalYearRange,
  lastDayOf,
  monthsBetween,
  nextMonth,
} from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

test("月の数は両端を含め、年をまたいで数え、月の末日は閏年を含めて返す", () => {
  expect(monthsBetween("2027-10", "2028-03")).toBe(6)
  expect(monthsBetween("2027-04", "2027-04")).toBe(1)
  expect(nextMonth("2027-12")).toBe("2028-01")
  expect(lastDayOf("2028-02")).toBe("2028-02-29")
  expect(lastDayOf("2027-02")).toBe("2027-02-28")
})

test("事業年度は月の初日に始まり月の末日に終わる1か月から12か月に限る", () => {
  expect(fiscalYearRange({ starts_on: "2027-04-01", ends_on: "2028-03-31" })).toEqual({
    first: "2027-04",
    last: "2028-03",
    months: 12,
  })
  expect(fiscalYearRange({ starts_on: "2027-04-01", ends_on: "2027-09-30" })?.months).toBe(6)
  expect(fiscalYearRange({ starts_on: "2027-04-02", ends_on: "2028-03-31" })).toBeNull()
  expect(fiscalYearRange({ starts_on: "2027-04-01", ends_on: "2028-03-30" })).toBeNull()
  expect(fiscalYearRange({ starts_on: "2027-04-01", ends_on: "2028-04-30" })).toBeNull()
  expect(fiscalYearRange({ starts_on: "2027-04-01", ends_on: "2027-03-31" })).toBeNull()
})
