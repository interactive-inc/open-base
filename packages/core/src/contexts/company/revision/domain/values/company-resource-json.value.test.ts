import { describe, expect, test } from "vitest"
import { CompanyResourceJsonValue } from "@open-base/core/company/revision/domain/values/company-resource-json.value"

const accepted = (value: unknown) => new CompanyResourceJsonValue({ value }).isValid

describe("CompanyResourceJsonValue", () => {
  test("有限の数値、文字列、真偽値と null を入れ子にできる", () => {
    expect(accepted({ items: [1, 0.5, false, "", null] })).toBe(true)
    for (const value of [NaN, Infinity, -Infinity, undefined, 1n, () => 1]) {
      expect(accepted({ key: [value] })).toBe(false)
    }
  })

  test("深さは20までとし、循環しても止める", () => {
    const nested = Array.from({ length: 20 }).reduce<unknown>((previous) => [previous], true)
    expect(accepted(nested)).toBe(true)
    expect(accepted({ nested })).toBe(false)
    const cyclic: unknown[] = []
    cyclic.push(cyclic)
    expect(accepted(cyclic)).toBe(false)
  })

  test("項目と配列は1,000件、名前は1文字から255文字まで", () => {
    const fields = Array.from({ length: 1000 }, (_, index) => [String(index), false])
    expect(accepted(Object.fromEntries(fields))).toBe(true)
    expect(accepted(Object.fromEntries([...fields, ["extra", true]]))).toBe(false)
    expect(accepted(fields)).toBe(true)
    expect(accepted([...fields, 1])).toBe(false)
    expect(accepted({ "": "empty" })).toBe(false)
    expect(accepted({ ["a".repeat(255)]: 0 })).toBe(true)
    expect(accepted({ ["a".repeat(256)]: 0 })).toBe(false)
  })
})
