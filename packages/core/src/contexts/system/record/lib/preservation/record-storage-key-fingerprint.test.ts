import { expect, test } from "vitest"
import { recordStorageKeyFingerprintsSchema } from "@open-base/core/system/record/lib/preservation/record-storage-key-fingerprint"

test("鍵の版は重複のない昇順に限る", () => {
  const first = { version: 1, digest: "a".repeat(64) }
  const second = { version: 2, digest: "b".repeat(64) }
  expect(recordStorageKeyFingerprintsSchema.safeParse([first, second]).success).toBe(true)
  expect(recordStorageKeyFingerprintsSchema.safeParse([first, first]).success).toBe(false)
  expect(recordStorageKeyFingerprintsSchema.safeParse([second, first]).success).toBe(false)
})
