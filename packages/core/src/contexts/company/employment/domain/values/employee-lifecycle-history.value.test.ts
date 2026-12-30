import { EmployeeLifecycleHistoryValue } from "@open-base/core/company/employment/domain/values/employee-lifecycle-history.value"
import { expect, test } from "vitest"

test("訂正の記録と訂正済みの発令を、予定や確定より先に表示する", () => {
  const history = new EmployeeLifecycleHistoryValue({ businessDate: "2028-02-29" })
  for (const eventOn of ["2028-02-28", "2028-02-29", "2028-03-01"]) {
    for (const corrected of [true, false]) {
      expect(history.displayStatus({ kind: "corrected", eventOn }, corrected)).toBe("correction")
    }
    expect(history.displayStatus({ kind: "hire", eventOn }, true)).toBe("corrected")
  }
  expect(history.displayStatus({ kind: "hire", eventOn: "2028-02-28" }, false)).toBe("confirmed")
  expect(history.displayStatus({ kind: "hire", eventOn: "2028-02-29" }, false)).toBe("confirmed")
  expect(history.displayStatus({ kind: "hire", eventOn: "2028-03-01" }, false)).toBe("scheduled")
})
