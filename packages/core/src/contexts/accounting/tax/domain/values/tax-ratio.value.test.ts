import { expect, test } from "vitest"
import { TaxRatioValue } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

const ratio = (numerator: number, denominator: number) =>
  new TaxRatioValue({ numerator, denominator })

test("約分すると同じ割合を同じ値とみなし、百分率は表示のためだけに求める", () => {
  expect(ratio(10, 100).compare(ratio(1, 10))).toBe(0)
  expect(ratio(0, 100).compare(ratio(0, 1))).toBe(0)
  expect(ratio(10, 100).compare(ratio(8, 100))).toBeGreaterThan(0)
  expect(ratio(1, 100).compare(ratio(8, 100))).toBeLessThan(0)
  expect(ratio(78, 10000).percent).toBe(0.78)
  expect(ratio(624, 10000).percent).toBe(6.24)
})

test("負の割合、0で割る割合、整数でない割合は作らない", () => {
  expect(() => ratio(-1, 100)).toThrow("invalid tax ratio")
  expect(() => ratio(1, 0)).toThrow("invalid tax ratio")
  expect(() => ratio(0.5, 100)).toThrow("invalid tax ratio")
})
