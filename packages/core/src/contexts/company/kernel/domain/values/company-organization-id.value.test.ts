import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

// 既存の導入の記録と migration がこの値を指すため、値を変えると既存の組織を辿れなくなる。
test("会社組織の ID は既知の UUID に固定されている", () => {
  expect(CompanyOrganizationIdValue.DEFAULT).toBe("ad4f6cb1-774b-43ae-950f-80e9bc67c66d")
})
