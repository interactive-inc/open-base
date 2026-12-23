import { expect, test } from "vitest"
import { NotFoundError } from "@/lib/errors"
import { positiveIntText } from "@/lib/positive-int-text"
import { validateIntParam } from "@/lib/validate-int-param"

test.each(["1", "42", "9007199254740991"])(
  "申請番号 %s を文字列として受け、HTTPで整数にする",
  (raw) => {
    expect(positiveIntText.parse(raw)).toBe(raw)
    expect(validateIntParam(raw, "application")).toBe(Number(raw))
  },
)

test.each([
  undefined,
  "",
  "0",
  "01",
  "-1",
  "1.0",
  "1e2",
  "0x10",
  " 1",
  "1/approve",
  "../admin",
  "9007199254740992",
  "0b7a3c1e-2f4d-4e5a-9b8c-7d6e5f4a3b2c",
])("番号として無効な %s をMCPとHTTPで拒否する", (raw) => {
  expect(positiveIntText.safeParse(raw).success).toBe(false)
  expect(() => validateIntParam(raw, "delegation")).toThrow(NotFoundError)
})
