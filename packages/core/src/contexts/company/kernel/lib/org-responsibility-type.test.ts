import { isValidOrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import { describe, expect, test } from "vitest"

describe("OrgResponsibilityType", () => {
  test("restores a stable uppercase responsibility code", () => {
    expect(isValidOrgResponsibilityType("MANAGER")).toBe(true)
  })

  test("rejects display labels and malformed codes", () => {
    expect(isValidOrgResponsibilityType("people operations")).toBe(false)
  })
})
