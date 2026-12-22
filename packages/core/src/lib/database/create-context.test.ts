import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { createUnitContext } from "./context.test-support"

test("D1だけを要求する境界を通っても実行環境を作り直さず、DBにも触れない", () => {
  const clock = new Date("2028-01-01T00:00:00Z")
  const request = createUnitContext(
    () => clock,
    () => "fixed",
  )
  const source: SystemD1Context = request
  const execution = createContext(source)
  expect(execution).toBe(request)
  expect(execution.var.now()).toBe(clock)
  expect(execution.var.uuid()).toBe("fixed")
})
