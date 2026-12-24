import { InvalidWorkforceIdError } from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { describe, expect, test } from "vitest"

describe("WorkforceIdValue.restore", () => {
  test("UUIDに限らず、空白を含まない128文字までのIDを受ける", () => {
    for (const value of [
      "01900061-0000-7000-8000-000000000001",
      "01900061-0000-7000-8000-000000000001:employment",
      "3F2B8C1E-5D4A-4B6C-9E7F-0A1B2C3D4E5F",
      "employee/1",
      "42",
      "x".repeat(128),
    ]) {
      expect(String(WorkforceIdValue.restore("employee", value))).toBe(value)
    }
  })

  test("空、空白を含むもの、長すぎるものは断る", () => {
    for (const value of [
      "",
      " employee-1",
      "employee 1",
      "employee-1\n",
      "employee\u30001",
      "x".repeat(129),
    ]) {
      expect(() => WorkforceIdValue.restore("employee", value)).toThrow(InvalidWorkforceIdError)
    }
  })
})
