import { expect, test } from "vitest"
import {
  containsIndividualNumber,
  hasIndividualNumberCheckDigit,
} from "@open-base/core/support/inquiry/domain/values/individual-number.value"

// 検査用数字の算式から作った架空の並び。実在の番号ではない。
const valid = "123456789018"

test("検査用数字は和を11で割った余りから求め、余りが1以下なら0になる", () => {
  expect(hasIndividualNumberCheckDigit(valid)).toBe(true)
  expect(hasIndividualNumberCheckDigit("123456789017")).toBe(false)
  // 11桁の和が11の倍数になる並びは、検査用数字が0になる。
  expect(hasIndividualNumberCheckDigit("000000000000")).toBe(true)
  expect(hasIndividualNumberCheckDigit("12345678901")).toBe(false)
  expect(hasIndividualNumberCheckDigit("12345678901a")).toBe(false)
})

test("12桁と4桁ずつの区切りを、全角を含めて見つける", () => {
  expect(containsIndividualNumber(`No. ${valid}`)).toBe(true)
  expect(containsIndividualNumber("1234 5678 9018")).toBe(true)
  expect(containsIndividualNumber("1234-5678-9018")).toBe(true)
  expect(containsIndividualNumber("番号は１２３４－５６７８－９０１８です")).toBe(true)
  expect(containsIndividualNumber("１２３４\u30005678\u30009018")).toBe(true)
})

test("検査用数字の合わない並び、桁の違う並び、別の区切りは拒否しない", () => {
  expect(containsIndividualNumber("123456789017")).toBe(false)
  expect(containsIndividualNumber("1234567890180")).toBe(false)
  expect(containsIndividualNumber("012-345-6789")).toBe(false)
  expect(containsIndividualNumber("1234.5678.9018")).toBe(false)
  expect(containsIndividualNumber("1234  5678 9018")).toBe(false)
  expect(containsIndividualNumber("Order 2027-04-01")).toBe(false)
})

test("16桁のカード番号のような並びの途中から始まる12桁も確かめる", () => {
  expect(containsIndividualNumber(`0000 ${"1234 5678 9018"}`)).toBe(true)
  expect(containsIndividualNumber("9999-1234-5678-9018")).toBe(true)
})
