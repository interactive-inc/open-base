import { InvalidOrganizationResponsibilityTypeError } from "@open-base/core/company/workforce/domain/errors"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import { expect, test } from "vitest"

test("安定した大文字の責任区分を復元する", () => {
  expect(String(new WorkforceResponsibilityTypeValue({ type: "PEOPLE_OPERATIONS" }).type)).toBe(
    "PEOPLE_OPERATIONS",
  )
})

test("表示ラベルや不正な責任区分の復元を拒否する", () => {
  expect(() => new WorkforceResponsibilityTypeValue({ type: "people-operations" })).toThrow(
    InvalidOrganizationResponsibilityTypeError,
  )
})
