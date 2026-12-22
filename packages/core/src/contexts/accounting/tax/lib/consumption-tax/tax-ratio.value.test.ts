import { expect, test } from "vitest"
import { taxRatioRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-ratio-rules"

test("割り算の端数を、切り捨て、切り上げ、四捨五入で整数にする", () => {
  const all = (n: bigint, d: bigint) =>
    (["floor", "ceil", "half_up"] as const).map((rounding) =>
      taxRatioRules.divideRounded(n, d, rounding),
    )
  expect(all(300n, 100n)).toEqual([3n, 3n, 3n])
  expect(all(349n, 100n)).toEqual([3n, 4n, 3n])
  expect(all(350n, 100n)).toEqual([3n, 4n, 4n])
  expect(all(0n, 101n)).toEqual([0n, 0n, 0n])
  expect(() => taxRatioRules.divideRounded(-1n, 100n, "floor")).toThrow(RangeError)
  expect(() => taxRatioRules.divideRounded(1n, 0n, "floor")).toThrow(RangeError)
})

test("約分して同じ税率を同じ値にし、百分率は表示のためだけに求める", () => {
  expect(taxRatioRules.reduceTaxRatio({ numerator: 10, denominator: 100 })).toEqual({
    numerator: 1,
    denominator: 10,
  })
  expect(taxRatioRules.reduceTaxRatio({ numerator: 0, denominator: 100 })).toEqual({
    numerator: 0,
    denominator: 1,
  })
  expect(taxRatioRules.taxRatioPercent({ numerator: 78, denominator: 10000 })).toBe(0.78)
  expect(taxRatioRules.taxRatioPercent({ numerator: 624, denominator: 10000 })).toBe(6.24)
})
