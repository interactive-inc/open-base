import { expect, test } from "bun:test"
import { hashAuthenticationAttemptKey } from "@system/lib/auth/hash-authentication-attempt-key"

test("同じ識別子と用途は同じ固定長のキーになり、入力はそのまま保存しない", async () => {
  const key = await hashAuthenticationAttemptKey("owner@example.test")
  expect(key).toBe(await hashAuthenticationAttemptKey("owner@example.test", "password"))
  expect(key).toMatch(/^login:password:[0-9a-f]{64}$/)
  expect(key).not.toContain("owner@example.test")
})

test("用途と識別子の大文字小文字を混ぜない", async () => {
  const password = await hashAuthenticationAttemptKey("Emp-A01", "password")
  expect(password).not.toBe(await hashAuthenticationAttemptKey("Emp-A01", "machine"))
  expect(password).not.toBe(await hashAuthenticationAttemptKey("emp-a01", "password"))
})

test("パスキーの接続元も同じIPv6接頭辞で数える", async () => {
  const prefix = await hashAuthenticationAttemptKey("2001:db8::1", "passkey")
  expect(prefix).toBe(await hashAuthenticationAttemptKey("2001:db8::abcd", "passkey"))
  expect(prefix).not.toBe(await hashAuthenticationAttemptKey("2001:db8:0:1::1", "passkey"))
})

test("既存の上限までの制御文字でも、保存キーは短い固定長になる", async () => {
  expect(await hashAuthenticationAttemptKey("\u0001".repeat(2048))).toHaveLength(79)
})
