import { InvalidOrganizationResponsibilityTypeError } from "@open-base/core/company/workforce/domain/errors"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { expect, test } from "vitest"

test("安定した大文字の責任区分を復元する", () => {
  expect(
    String(workforceResponsibilityType.restoreWorkforceResponsibilityType("PEOPLE_OPERATIONS")),
  ).toBe("PEOPLE_OPERATIONS")
})

test("表示ラベルや不正な責任区分の復元を拒否する", () => {
  expect(() =>
    workforceResponsibilityType.restoreWorkforceResponsibilityType("people-operations"),
  ).toThrow(InvalidOrganizationResponsibilityTypeError)
})
