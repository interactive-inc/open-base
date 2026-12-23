import { InvalidWorkforceIdError } from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { describe, expect, test } from "vitest"

describe("WorkforceIdValue.restore", () => {
  test("accepts lowercase UUID identifiers", () => {
    expect(
      String(WorkforceIdValue.restore("employee", "01900061-0000-7000-8000-000000000001")),
    ).toBe("01900061-0000-7000-8000-000000000001")
    expect(
      String(WorkforceIdValue.restore("employment", "3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f")),
    ).toBe("3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f")
  })

  test("rejects empty, padded, unsafe, and oversized identifiers", () => {
    for (const value of [
      "",
      " employee-1",
      "employee/1",
      "employee:01.HQ",
      "42",
      "01900061-0000-7000-8000-00000000000G",
      "3F2B8C1E-5D4A-4B6C-9E7F-0A1B2C3D4E5F",
      "x".repeat(129),
    ]) {
      expect(() => WorkforceIdValue.restore("employee", value)).toThrow(InvalidWorkforceIdError)
    }
  })
})
