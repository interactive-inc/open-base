import { expect, test } from "vitest"
import { FollowUpCodeValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/follow-up-code.value"

const fixed = (length: number) => new Uint8Array(length).map((_, index) => index * 13)

test("確認の番号は160ビットの乱数を32文字にし、4文字ごとに区切って見せる", () => {
  const code = FollowUpCodeValue.generate(fixed)
  expect(code.normalized).toHaveLength(32)
  expect(code.display()).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/u)
  expect(() => FollowUpCodeValue.generate(() => new Uint8Array(19))).toThrow()
})

test("入力は大文字と小文字、区切り、紛らわしい文字の違いを許し、形が違えば読まない", () => {
  const code = FollowUpCodeValue.generate(fixed)
  const typed = code
    .display()
    .toLowerCase()
    .replaceAll("-", " ")
    .replaceAll("1", "l")
    .replaceAll("0", "o")
  expect(FollowUpCodeValue.parse(typed)?.normalized).toBe(code.normalized)
  expect(FollowUpCodeValue.parse(code.normalized.slice(1))).toBeNull()
  expect(FollowUpCodeValue.parse(`${code.normalized.slice(1)}U`)).toBeNull()
})

test("番号そのものは残さず、ハッシュで照合する", async () => {
  const code = FollowUpCodeValue.generate(fixed)
  const digest = await code.digest()
  expect(digest).toMatch(/^[0-9a-f]{64}$/u)
  expect(digest).not.toContain(code.normalized.toLowerCase())
  expect(await FollowUpCodeValue.parse(code.display())!.digest()).toBe(digest)
})

test("暗号化した番号は同じ冪等キーでだけ戻せる", async () => {
  const code = FollowUpCodeValue.generate(fixed)
  const key = crypto.randomUUID()
  const sealed = await code.seal(key)
  expect(sealed).not.toContain(code.normalized)
  expect((await FollowUpCodeValue.unseal(sealed, key))?.normalized).toBe(code.normalized)
  expect(await FollowUpCodeValue.unseal(sealed, crypto.randomUUID())).toBeNull()
  expect(await FollowUpCodeValue.unseal("broken", key)).toBeNull()
})
