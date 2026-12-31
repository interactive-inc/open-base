import { describe, expect, test } from "vitest"
import { CompanyProcedureConditionsValue } from "@open-base/core/company/procedure/domain/values/company-procedure-conditions.value"

const objectOnly = new CompanyProcedureConditionsValue({ arrayAccess: "none" })
const indexed = new CompanyProcedureConditionsValue({ arrayAccess: "index" })
const numeric = new CompanyProcedureConditionsValue({ arrayAccess: "numeric_property" })

describe("CompanyProcedureConditionsValue", () => {
  test("配列を通れる条件でも長さや継承した項目、取得用の関数は読まない", () => {
    const row = Object.create({ inherited: "hidden" })
    Object.defineProperty(row, "getter", {
      get: () => {
        throw new Error("unreachable")
      },
    })
    const entries = Object.assign([row, "second"], { "01": "named", other: false })
    for (const reader of [objectOnly, indexed, numeric]) {
      expect(reader.read(row, "inherited")).toBeUndefined()
      expect(reader.read(row, "getter")).toBeUndefined()
      expect(reader.read({ entries }, "entries.length")).toBeUndefined()
      expect(reader.read({ entries }, "entries.other")).toBeUndefined()
      expect(reader.read({ value: { n: 0 } }, "value.n")).toBe(0)
    }
    expect(objectOnly.read(entries, "1")).toBeUndefined()
    expect(indexed.read(entries, "1")).toBe("second")
    expect(indexed.read(entries, "01")).toBeUndefined()
    expect(numeric.read(entries, "01")).toBe("named")
    expect(numeric.read(entries, "1")).toBe("second")
  })

  test("存在、等号、候補のいずれか、数値の比較と比較不能を区別する", () => {
    expect(indexed.compare(0, "exists", undefined)).toBe(true)
    expect(indexed.compare(null, "exists", true)).toBe(false)
    expect(indexed.compare(undefined, "exists", null)).toBe(false)
    expect(indexed.compare("5", "eq", 5)).toBe(false)
    expect(indexed.compare("5", "neq", 5)).toBe(true)
    expect(indexed.compare(5, "in", [4, 5])).toBe(true)
    expect(indexed.compare(5, "in", 5)).toBeNull()
    expect(indexed.compare(5, "gt", 5)).toBe(false)
    expect(indexed.compare(5, "gte", 5)).toBe(true)
    expect(indexed.compare(5, "lt", 5)).toBe(false)
    expect(indexed.compare(5, "lte", 5)).toBe(true)
    expect(indexed.compare(5, "gt", "4")).toBeNull()
  })

  test("選んだ等しさを等号、不等号と候補の全てで使う", () => {
    const same = new CompanyProcedureConditionsValue({
      arrayAccess: "index",
      equals: (left, right) => JSON.stringify(left) === JSON.stringify(right),
    })
    expect(same.compare([1], "eq", [1])).toBe(true)
    expect(same.compare([1], "neq", [1])).toBe(false)
    expect(same.compare([1], "in", [[1]])).toBe(true)
    expect(objectOnly.compare([1], "eq", [1])).toBe(false)
    expect(objectOnly.compare([1], "in", [[1]])).toBe(false)
  })

  test("条件の無い段、判断が残る段、他の条件で結論が決まる段を区別する", () => {
    for (const mode of ["all", "any"] as const) {
      expect(indexed.applies(mode, [])).toBe(true)
      expect(indexed.applies(mode, [null])).toBeNull()
      expect(indexed.applies(mode, [true, true])).toBe(true)
      expect(indexed.applies(mode, [false, false])).toBe(false)
      expect(indexed.applies(mode, [true, false, null])).toBe(mode === "any")
    }
    expect(indexed.applies("all", [null, true])).toBeNull()
    expect(indexed.applies("any", [null, true])).toBe(true)
    expect(indexed.applies("all", [null, false])).toBe(false)
    expect(indexed.applies("any", [null, false])).toBeNull()
  })
})
