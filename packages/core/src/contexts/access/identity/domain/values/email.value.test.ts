import { describe, expect, test } from "vitest"
import { EmailValue } from "@open-base/core/access/identity/domain/values/email.value"

describe("EmailValue", () => {
  test("前後空白を除去し小文字化する", () => {
    const email = EmailValue.create("\t　YOU@Example.COM　\n")
    expect(email instanceof EmailValue ? email.toString() : email).toBe("you@example.com")
    expect(Object.isFrozen(email)).toBe(true)
  })

  test("途中の空白は正規化で消さない", () => {
    expect(EmailValue.create("foo bar@example.com")).toBeInstanceOf(Error)
  })

  test("正規化した後にメールの形式を確かめる", () => {
    expect(EmailValue.create("not-an-email")).toBeInstanceOf(Error)
    expect(EmailValue.create("   ")).toBeInstanceOf(Error)
  })
})

test("複数の登録先の重複はASCIIの大小だけを区別せずに判定する", () => {
  expect(EmailValue.areDistinctAccounts(["Upper", "UPPER"])).toBe(false)
  expect(EmailValue.areDistinctAccounts(["Ä", "ä"])).toBe(true)
  expect(EmailValue.areDistinctAccounts(["a", " a"])).toBe(true)
})
