import { fakeWriteEffect } from "@open-base/core/lib/database/context.test-support"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => fakeWriteEffect({ name })

export const testSealer = JsonSealer.fromEnv(undefined, "TEST_KEYS")
export const erasureAccess = {
  guards: [],
  accountId: "account",
  requestId: "request",
  now: new Date("2027-01-01T00:00:00Z"),
}

export const handlerAccess = {
  ...erasureAccess,
  employeeId: "employee",
  scopes: [],
  contents: testSealer,
  record: () => guardOf("access"),
}
