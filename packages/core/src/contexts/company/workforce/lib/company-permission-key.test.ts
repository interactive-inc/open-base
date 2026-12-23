import { expect, test } from "vitest"
import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/lib/company-permission-key"

test("Company権限キーは会社・組織・雇用・役員等の語彙だけを持つ", () => {
  expect(COMPANY_PERMISSION_KEYS).toEqual([
    "org:read",
    "org:write",
    "master:org:write",
    "master:grade:write",
    "master:position:write",
    "employee:read",
    "employee:attributes:read",
    "employee:write",
    "employee:write:basic",
    "employee:write:attributes",
    "account_link:write",
    "officer:write",
  ])
  expect(new Set(COMPANY_PERMISSION_KEYS).size).toBe(COMPANY_PERMISSION_KEYS.length)
})
