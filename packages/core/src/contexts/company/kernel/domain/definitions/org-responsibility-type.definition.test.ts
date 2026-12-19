import { isOrgResponsibilityType } from "@open-base/core/company/kernel/domain/definitions/org-responsibility-type.definition"
import { describe, expect, test } from "vitest"

describe("OrgResponsibilityType", () => {
  test("restores a stable uppercase responsibility code", () => {
    expect(isOrgResponsibilityType("MANAGER")).toBe(true)
  })

  test("rejects display labels and malformed codes", () => {
    expect(isOrgResponsibilityType("people operations")).toBe(false)
  })
})
