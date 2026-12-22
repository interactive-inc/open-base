import { expect, test } from "vitest"
import { isAuthorizationRejected } from "@open-base/core/system/authorization/interface/operations/utils"

test.each(["machine", "human"] as const)("再照合で拒否された %s の主体だけを識別する", (kind) => {
  const other = kind === "machine" ? "human" : "machine"
  const marker = "system_" + kind + "_authorization_changed"
  for (const message of [
    "bad JSON path: '" + marker + "'",
    'JSON path error near "' + marker + '"',
  ]) {
    const failure = new Error("batch failed", { cause: new Error(message) })
    expect(isAuthorizationRejected(kind, failure)).toBe(true)
    expect(isAuthorizationRejected(other, failure)).toBe(false)
  }
  expect(isAuthorizationRejected(kind, new Error(marker))).toBe(false)
  const cycle = new Error("unrelated")
  cycle.cause = cycle
  expect(isAuthorizationRejected(kind, cycle)).toBe(false)
})
