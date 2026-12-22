import { fakeWriteEffect } from "@open-base/core/lib/database/context.test-support"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => fakeWriteEffect({ name })

/** 決まった乱数。確認の番号を試験で決めるために使う。 */
export const fixedRandom = (seed: number) => (length: number) =>
  new Uint8Array(length).map((_, index) => (index * 31 + seed) % 256)

export const testSealer = JsonSealer.fromEnv(undefined, "TEST_KEYS")
const actor = {
  guards: [],
  accountId: "account",
  requestId: "request",
  now: new Date("2027-01-01T00:00:00Z"),
}

export const handlerAccess = {
  ...actor,
  employeeId: "employee",
  kinds: [],
  contents: testSealer,
  record: () => guardOf("access"),
}
