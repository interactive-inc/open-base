import { expect, spyOn, test } from "bun:test"
import { verifySystemPassword } from "@system/interface/operations/verify-system-password"
import { hashPassword } from "@system/lib/auth/hash-password"

test("正しい資格だけを受け付け、誤りは拒否する", async () => {
  const stored = await hashPassword("fixture-password", "fixture-pepper")
  expect(await verifySystemPassword("fixture-password", stored, "fixture-pepper")).toBe(true)
  expect(await verifySystemPassword("wrong-password", stored, "fixture-pepper")).toBe(false)
})

test("資格が無くても照合の負荷を払い、必ず拒否する", async () => {
  const derive = spyOn(crypto.subtle, "deriveBits")
  try {
    expect(await verifySystemPassword("fixture-password", null, "fixture-pepper")).toBe(false)
    expect(derive).toHaveBeenCalledTimes(1)
  } finally {
    derive.mockRestore()
  }
})
