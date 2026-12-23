import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import { describe, expect, test } from "vitest"

describe("OrgResponsibilityType", () => {
  test("restores a stable uppercase responsibility code", () => {
    expect(OrgResponsibilityTypeValue.isValid("MANAGER")).toBe(true)
  })

  test("rejects display labels and malformed codes", () => {
    expect(OrgResponsibilityTypeValue.isValid("people operations")).toBe(false)
  })
})
