import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"
import { expect, test } from "vitest"

test("年度の月一覧は両端を含み、年を越えても12か月に収まる", () => {
  expect(budgetMonthRules.list({ starts_month: "2023-12", ends_month: "2024-02" })).toEqual([
    "2023-12",
    "2024-01",
    "2024-02",
  ])
  expect(budgetMonthRules.list({ starts_month: "2023-04", ends_month: "2024-03" })).toHaveLength(12)
  expect(budgetMonthRules.list({ starts_month: "2023-04", ends_month: "2024-04" })).toEqual([])
  expect(budgetMonthRules.list({ starts_month: "2023-04", ends_month: "2023-03" })).toEqual([])
})

test("月末はうるう年の2月と平年の2月で異なる", () => {
  expect(budgetMonthRules.range("2024-02").ends_on).toBe("2024-02-29")
  expect(budgetMonthRules.range("2100-02").ends_on).toBe("2100-02-28")
})
