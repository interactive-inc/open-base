import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

/** 決まった乱数。確認の番号を試験で決めるために使う。 */
export const fixedRandom = (seed: number) => (length: number) =>
  new Uint8Array(length).map((_, index) => (index * 31 + seed) % 256)

export const testSealer = JsonSealer.fromEnv(undefined, "TEST_KEYS")

/** 担当者の判定が返す担当者。 */
export const handlerOf = (employeeId = "employee") => ({
  employeeId,
  kinds: ["public_interest"],
  today: "2027-04-10",
})
