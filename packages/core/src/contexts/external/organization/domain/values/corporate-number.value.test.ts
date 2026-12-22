import { expect, test } from "vitest"
import { corporateNumberRules } from "@open-base/core/external/organization/lib/corporate-number-rules"

test("検査用数字が算式に合う13桁だけを法人番号として受け付ける", () => {
  // 架空の基礎番号 999999999990 の Σ Pn×Qn は 153 で9の倍数なので、検査用数字は 9。
  expect(corporateNumberRules.isCorporateNumber("9999999999990")).toBe(true)
  expect(corporateNumberRules.isCorporateNumber("1999999999990")).toBe(false)
  expect(corporateNumberRules.isCorporateNumber("999999999999")).toBe(false)
  expect(corporateNumberRules.isCorporateNumber("99999999999901")).toBe(false)
  expect(corporateNumberRules.isCorporateNumber("999999999999a")).toBe(false)
  // 検査用数字は1から9で、0にはならない。
  expect(corporateNumberRules.isCorporateNumber("0000000000000")).toBe(false)
})

test("最下位の桁から奇数の桁を1倍、偶数の桁を2倍で数える", () => {
  // 基礎番号 000000000001 は P1 = 1 で Σ = 1、検査用数字は 8。
  expect(corporateNumberRules.isCorporateNumber("8000000000001")).toBe(true)
  // 基礎番号 000000000010 は P2 = 1 で Σ = 2、検査用数字は 7。
  expect(corporateNumberRules.isCorporateNumber("7000000000010")).toBe(true)
  expect(corporateNumberRules.isCorporateNumber("8000000000010")).toBe(false)
  // Σ が9の倍数なら検査用数字は9。
  expect(corporateNumberRules.isCorporateNumber("9000000000000")).toBe(true)
})
