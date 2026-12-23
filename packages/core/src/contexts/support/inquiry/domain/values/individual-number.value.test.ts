import { expect, test } from "vitest"
import { IndividualNumberValue } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

// 検査用数字の算式から作った架空の並び。実在の番号ではない。
const valid = "123456789018"

test("検査用数字は和を11で割った余りから求め、余りが1以下なら0になる", () => {
  expect(IndividualNumberValue.isValid(valid)).toBe(true)
  expect(IndividualNumberValue.isValid("123456789017")).toBe(false)
  // 11桁の和が11の倍数になる並びは、検査用数字が0になる。
  expect(IndividualNumberValue.isValid("000000000000")).toBe(true)
  expect(IndividualNumberValue.isValid("12345678901")).toBe(false)
  expect(IndividualNumberValue.isValid("12345678901a")).toBe(false)
})

test("12桁と4桁ずつの区切りを、全角を含めて見つける", () => {
  expect(IndividualNumberValue.findIn(`No. ${valid}`)?.digits).toBe(valid)
  expect(IndividualNumberValue.findIn("1234 5678 9018")?.digits).toBe(valid)
  expect(IndividualNumberValue.findIn("1234-5678-9018")?.digits).toBe(valid)
  expect(IndividualNumberValue.findIn("番号は１２３４－５６７８－９０１８です")?.digits).toBe(valid)
  expect(IndividualNumberValue.findIn("１２３４\u30005678\u30009018")?.digits).toBe(valid)
})

test("検査用数字の合わない並び、桁の違う並び、別の区切りは拒否しない", () => {
  expect(IndividualNumberValue.findIn("123456789017")).toBeNull()
  expect(IndividualNumberValue.findIn("1234567890180")).toBeNull()
  expect(IndividualNumberValue.findIn("012-345-6789")).toBeNull()
  expect(IndividualNumberValue.findIn("1234.5678.9018")).toBeNull()
  expect(IndividualNumberValue.findIn("1234  5678 9018")).toBeNull()
  expect(IndividualNumberValue.findIn("Order 2027-04-01")).toBeNull()
})

test("16桁のカード番号のような並びの途中から始まる12桁も確かめる", () => {
  expect(IndividualNumberValue.findIn(`0000 ${"1234 5678 9018"}`)?.digits).toBe(valid)
  expect(IndividualNumberValue.findIn("9999-1234-5678-9018")?.digits).toBe(valid)
})
