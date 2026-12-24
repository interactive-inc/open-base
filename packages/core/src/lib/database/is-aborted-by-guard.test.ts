import { describe, expect, test } from "vitest"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

describe("isAbortedByGuard", () => {
  test("意図的なmalformed JSONだけをguard abortとして判定する", () => {
    expect(isAbortedByGuard(new Error("D1_ERROR: malformed JSON"))).toBe(true)
    expect(isAbortedByGuard(new Error("D1_ERROR: constraint failed"))).toBe(false)
    expect(isAbortedByGuard("malformed JSON")).toBe(false)
    expect(isAbortedByGuard(null)).toBe(false)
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
})
