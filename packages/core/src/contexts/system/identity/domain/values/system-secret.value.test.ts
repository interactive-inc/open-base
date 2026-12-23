import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { expect, test } from "vitest"

test("発行した値は小文字16進の64文字で、形の違う値を見分ける", () => {
  const secret = SystemSecretValue.generate()
  if (secret instanceof Error) {
    throw secret
  }
  expect(secret.toString()).toMatch(/^[0-9a-f]{64}$/)
  expect(secret.isWellFormed).toBe(true)

  for (const value of ["", "a".repeat(63), "A".repeat(64), "g".repeat(64), "a".repeat(65)]) {
    expect(new SystemSecretValue({ value }).isWellFormed).toBe(false)
  }
})

test("SHA-256の小文字16進にする。raw secretはJSONに出ない", async () => {
  const secret = new SystemSecretValue({ value: "abc" })

  expect(await secret.hash()).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  )
  expect(JSON.stringify(secret)).not.toContain("abc")
})
