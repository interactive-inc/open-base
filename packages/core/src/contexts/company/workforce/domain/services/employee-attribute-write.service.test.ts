import { EmployeeAttributeWriteService } from "@open-base/core/company/workforce/domain/services/employee-attribute-write.service"
import { expect, test } from "vitest"

test("System管理・包括write・属性writeだけに労務属性の書込を許す", () => {
  expect(
    new EmployeeAttributeWriteService().canWriteEmployeeAttributes(new Set(["system:admin"])),
  ).toBe(true)
  expect(
    new EmployeeAttributeWriteService().canWriteEmployeeAttributes(new Set(["employee:write"])),
  ).toBe(true)
  expect(
    new EmployeeAttributeWriteService().canWriteEmployeeAttributes(
      new Set(["employee:write:attributes"]),
    ),
  ).toBe(true)
  expect(
    new EmployeeAttributeWriteService().canWriteEmployeeAttributes(
      new Set(["employee:write:basic"]),
    ),
  ).toBe(false)
})
