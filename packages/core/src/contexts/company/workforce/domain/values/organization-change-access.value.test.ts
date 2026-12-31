import { OrganizationChangeAccessValue } from "@open-base/core/company/workforce/domain/values/organization-change-access.value"
import { expect, test } from "vitest"

test("会社の変更資格と、すべての変更対象についての個別権限を必要とする", () => {
  const actor = {
    hasCapability: (name: string) => name === "company:write",
    hasPermission: (name: string) => name === "org:write" || name === "employee:write:attributes",
  }

  expect(new OrganizationChangeAccessValue({ actor }).allows(["site", "grade-assignment"])).toBe(
    true,
  )
  expect(
    new OrganizationChangeAccessValue({ actor }).allows(["site", "grade-assignment", "grade"]),
  ).toBe(false)
  expect(
    new OrganizationChangeAccessValue({ actor: { ...actor, hasCapability: () => false } }).allows([
      "site",
    ]),
  ).toBe(false)
})

test("変更対象が空、未対応、または組み込みのプロパティ名なら拒否する", () => {
  const actor = { hasCapability: () => true, hasPermission: () => true }

  for (const types of [[], ["site", "unknown"], ["__proto__"], ["constructor"], ["toString"]]) {
    expect(new OrganizationChangeAccessValue({ actor }).allows(types)).toBe(false)
  }
})
