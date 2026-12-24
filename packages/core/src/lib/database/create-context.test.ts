import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { createUnitContext } from "./context.test-support"

const untouchableDatabase = new Proxy(
  {},
  {
    get() {
      throw new Error("Unexpected database access in unit test")
    },
  },
) as D1Database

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

test("部品の足りない入口から組み立てるときも、要求の監査の情報を引き継ぐ", () => {
  const auditContext = {
    requestId: "request-1",
    clientName: "api",
    clientIp: "192.0.2.1",
    externalRequestId: null,
  } as const
  const clock = new Date("2028-01-01T00:00:00Z")
  const execution = createContext(
    { env: { DB: untouchableDatabase }, var: { auditContext } },
    () => clock,
  )
  expect(execution.var.auditContext).toEqual(auditContext)
  expect(execution.var.now()).toBe(clock)
})

test("D1だけを渡した入口には、監査の情報が無い", () => {
  expect(createContext(untouchableDatabase).var.auditContext).toBeUndefined()
  expect(createContext({ env: { DB: untouchableDatabase } }).var.auditContext).toBeUndefined()
})
