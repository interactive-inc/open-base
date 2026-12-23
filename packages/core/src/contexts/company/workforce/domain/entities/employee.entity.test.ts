import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { EmployeeEntity } from "@open-base/core/company/workforce/domain/entities/employee.entity"
import { InvalidEmployeeError } from "@open-base/core/company/workforce/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { describe, expect, test } from "vitest"

const canonical = {
  id: WorkforceIdValue.restore("employee", testLiteralId("employee:1")),
  officialName: "山田 太郎",
  employeeCode: "E-001",
  email: "taro@example.com",
  phone: null,
} as const

describe("EmployeeEntity", () => {
  test("restores and freezes a canonical Employee profile", () => {
    const employee = EmployeeEntity.restore(canonical)

    expect(employee).toBeInstanceOf(EmployeeEntity)
    expect(Object.isFrozen(employee)).toBe(true)
  })

  test("rejects blank, padded, controlled, and oversized profile values", () => {
    for (const officialName of ["", " Taro", "Taro\u0000", "x".repeat(201)]) {
      expect(EmployeeEntity.restore({ ...canonical, officialName })).toBeInstanceOf(
        InvalidEmployeeError,
      )
    }
  })
})
