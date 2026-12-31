import { describe, expect, test } from "vitest"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

describe("isAbortedByGuard", () => {
  test("意図的なmalformed JSONだけをguard abortとして判定する", () => {
    expect(isAbortedByGuard(new Error("D1_ERROR: malformed JSON"))).toBe(true)
    expect(isAbortedByGuard(new Error("D1_ERROR: constraint failed"))).toBe(false)
    expect(isAbortedByGuard("malformed JSON")).toBe(false)
    expect(isAbortedByGuard(null)).toBe(false)
  })

  test("理由のない更新の判定は他の制約や包まれた失敗に広げない", () => {
    const malformed = new Error("D1_ERROR: malformed JSON")
    for (const cause of [
      new Error("UNIQUE constraint failed"),
      new Error("D1_ERROR: malformed json"),
      new Error("other", { cause: malformed }),
      { message: malformed.message },
      "malformed JSON",
    ]) {
      expect(isAbortedByGuard(cause)).toBe(false)
    }
    expect(isAbortedByGuard(malformed)).toBe(true)
  })

  test("理由を渡すと、その理由で止まった失敗だけを判定する", () => {
    for (const message of [
      "D1_ERROR: bad JSON path: 'example_changed': SQLITE_ERROR",
      "JSON path error near 'example_changed'",
    ]) {
      expect(isAbortedByGuard(new Error(message), "example_changed")).toBe(true)
      expect(isAbortedByGuard(new Error(message), "example")).toBe(false)
      expect(isAbortedByGuard(new Error(message))).toBe(false)
    }
    expect(isAbortedByGuard(new Error("D1_ERROR: malformed JSON"), "example_changed")).toBe(false)
    expect(isAbortedByGuard("bad JSON path: 'example_changed'", "example_changed")).toBe(false)
  })

  test("直接の失敗と、包まれた理由の識別を分ける", () => {
    const cause = new Error("bad JSON path: 'other' / JSON path error near \"EXAMPLE_CHANGED\"")
    const outer = new Error("batch failed", { cause })
    expect(isAbortedByGuard(outer, "example_changed")).toBe(false)
    expect(isAbortedByGuard(outer, "example_changed", "causes")).toBe(true)
    expect(isAbortedByGuard(outer, "example.changed", "causes")).toBe(false)
    expect(isAbortedByGuard(outer, "example", "causes")).toBe(false)
    expect(isAbortedByGuard(outer, undefined, "causes")).toBe(false)
    expect(
      isAbortedByGuard(new Error("failed", { cause: "bad JSON path: 'other'" }), "other", "causes"),
    ).toBe(false)
  })

  test("原因が循環しても、無関係な障害を競合と見なさない", () => {
    const first = new Error("failed")
    const second = new Error("malformed JSON", { cause: first })
    first.cause = second
    expect(isAbortedByGuard(first, "example", "causes")).toBe(false)
    expect(isAbortedByGuard(first)).toBe(false)
    expect(isAbortedByGuard(first, undefined, "causes")).toBe(true)
  })
})
