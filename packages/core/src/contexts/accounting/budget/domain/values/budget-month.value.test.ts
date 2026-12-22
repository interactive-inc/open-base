import { expect, test } from "vitest"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

test("年度の月を年をまたいで古い順に並べ、12か月を超える年度と逆の年度は空にする", () => {
  expect(budgetMonthRules.list({ starts_month: "2027-04", ends_month: "2028-03" })).toEqual([
    "2027-04",
    "2027-05",
    "2027-06",
    "2027-07",
    "2027-08",
    "2027-09",
    "2027-10",
    "2027-11",
    "2027-12",
    "2028-01",
    "2028-02",
    "2028-03",
  ])
  expect(budgetMonthRules.list({ starts_month: "2027-10", ends_month: "2027-10" })).toEqual([
    "2027-10",
  ])
  expect(budgetMonthRules.list({ starts_month: "2027-04", ends_month: "2028-04" })).toEqual([])
  expect(budgetMonthRules.list({ starts_month: "2027-04", ends_month: "2027-03" })).toEqual([])
  expect(budgetMonthRules.count("2027-11", "2028-02")).toBe(4)
})

test("月の初日と末日を閏年も含めて返す", () => {
  expect(budgetMonthRules.range("2028-02")).toEqual({
    starts_on: "2028-02-01",
    ends_on: "2028-02-29",
  })
  expect(budgetMonthRules.range("2027-12")).toEqual({
    starts_on: "2027-12-01",
    ends_on: "2027-12-31",
  })
})
