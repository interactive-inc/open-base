import { expect, test } from "vitest"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

const month = (value: string) => new FixedAssetMonthValue({ value })

test("月の数は両端を含め、年をまたいで数え、月の末日は閏年を含めて返す", () => {
  expect(month("2027-10").countTo(month("2028-03"))).toBe(6)
  expect(month("2027-04").countTo(month("2027-04"))).toBe(1)
  expect(month("2027-12").plus(1).value).toBe("2028-01")
  expect(month("2028-02").lastDay).toBe("2028-02-29")
  expect(month("2027-02").lastDay).toBe("2027-02-28")
})
