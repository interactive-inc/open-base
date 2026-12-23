import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { expect, test } from "vitest"

const id = "0190006a-0000-7000-8000-00000000000a"

test("小文字のUUIDだけを、直さずに受け取る", () => {
  expect(String(new AccountIdValue({ value: id }).value)).toBe(id)
  expect(AccountIdValue.isValid(id)).toBe(true)
  for (const value of [id.toUpperCase(), ` ${id}`, "account-1", ""]) {
    expect(() => new AccountIdValue({ value })).toThrow()
    expect(AccountIdValue.isValid(value)).toBe(false)
  }
  expect(AccountIdValue.isValid(null)).toBe(false)
})
