import { expect, test } from "vitest"
import { privacyTransitionRules } from "@open-base/core/compliance/privacy/lib/privacy-transition-rules"

test("対応済みと一部の対応は対応中からだけ進め、終えた請求からは進めない", () => {
  expect(privacyTransitionRules.canTransitionPrivacyRequest("received", "verifying")).toBe(true)
  expect(privacyTransitionRules.canTransitionPrivacyRequest("received", "responded")).toBe(false)
  expect(
    privacyTransitionRules.canTransitionPrivacyRequest("verifying", "partially_responded"),
  ).toBe(false)
  expect(privacyTransitionRules.canTransitionPrivacyRequest("in_progress", "responded")).toBe(true)
  expect(privacyTransitionRules.canTransitionPrivacyRequest("received", "refused")).toBe(true)
  expect(privacyTransitionRules.canTransitionPrivacyRequest("in_progress", "in_progress")).toBe(
    true,
  )
  for (const final of ["responded", "partially_responded", "refused", "withdrawn"] as const) {
    expect(privacyTransitionRules.canTransitionPrivacyRequest(final, final)).toBe(false)
    expect(privacyTransitionRules.canTransitionPrivacyRequest(final, "in_progress")).toBe(false)
  }
})
