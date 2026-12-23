import { expect, test } from "vitest"
import { BudgetFiscalYearValue } from "@open-base/core/accounting/budget/domain/values/budget-fiscal-year.value"

const year = (starts_month: string, ends_month: string) =>
  new BudgetFiscalYearValue({ starts_month, ends_month })

test("年度の月は両端を含み、年をまたいで古い順に並ぶ", () => {
  expect(year("2023-12", "2024-02").months).toEqual(["2023-12", "2024-01", "2024-02"])
  expect(year("2027-10", "2027-10").months).toEqual(["2027-10"])
  expect(year("2027-04", "2028-03").months).toHaveLength(12)
})

test("12か月を超える年度、逆の年度、暦に無い月を受け付けない", () => {
  expect(() => year("2027-04", "2028-04")).toThrow("invalid fiscal year")
  expect(() => year("2027-04", "2027-03")).toThrow("invalid fiscal year")
  expect(() => year("2027-13", "2028-03")).toThrow("invalid fiscal year")
})

test("初日と末日を閏年も含めて返す", () => {
  expect(year("2028-02", "2028-02")).toMatchObject({ startsOn: "2028-02-01", endsOn: "2028-02-29" })
  expect(year("2100-02", "2100-02").endsOn).toBe("2100-02-28")
  expect(year("2027-12", "2027-12").endsOn).toBe("2027-12-31")
})

test("同じ月を含む年度だけが重なる", () => {
  expect(year("2027-04", "2028-03").overlaps(year("2028-03", "2029-02"))).toBe(true)
  expect(year("2027-04", "2028-03").overlaps(year("2028-04", "2029-03"))).toBe(false)
  expect(year("2027-04", "2028-03").equals(year("2027-04", "2028-02"))).toBe(false)
})
