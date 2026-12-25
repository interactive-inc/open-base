import { expect, test } from "vitest"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"

test.each(["machine", "read", "human"] as const)(
  "再照合で拒否された %s の主体だけを識別する",
  (kind) => {
    const other = kind === "machine" ? "human" : "machine"
    const marker = "system_" + kind + "_authorization_changed"
    for (const message of [
      "bad JSON path: '" + marker + "'",
      'JSON path error near "' + marker + '"',
    ]) {
      const failure = new Error("batch failed", { cause: new Error(message) })
      expect(new AuthorizationRecheckFailureValue({ cause: failure }).rejects(kind)).toBe(true)
      expect(new AuthorizationRecheckFailureValue({ cause: failure }).rejects(other)).toBe(false)
    }
    expect(new AuthorizationRecheckFailureValue({ cause: new Error(marker) }).rejects(kind)).toBe(
      false,
    )
    const cycle = new Error("unrelated")
    cycle.cause = cycle
    expect(new AuthorizationRecheckFailureValue({ cause: cycle }).rejects(kind)).toBe(false)
  },
)
