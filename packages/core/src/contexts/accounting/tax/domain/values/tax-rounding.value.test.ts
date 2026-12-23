import { expect, test } from "vitest"
import { TaxRoundingValue } from "@open-base/core/accounting/tax/domain/values/tax-rounding.value"

test("割り算の端数を、切り捨て、切り上げ、四捨五入で整数にする", () => {
  const all = (n: bigint, d: bigint) =>
    (["floor", "ceil", "half_up"] as const).map((mode) =>
      new TaxRoundingValue({ mode }).divide(n, d),
    )
  expect(all(300n, 100n)).toEqual([3n, 3n, 3n])
  expect(all(349n, 100n)).toEqual([3n, 4n, 3n])
  expect(all(350n, 100n)).toEqual([3n, 4n, 4n])
  expect(all(0n, 101n)).toEqual([0n, 0n, 0n])
  const floor = new TaxRoundingValue({ mode: "floor" })
  expect(() => floor.divide(-1n, 100n)).toThrow(RangeError)
  expect(() => floor.divide(1n, 0n)).toThrow(RangeError)
})
