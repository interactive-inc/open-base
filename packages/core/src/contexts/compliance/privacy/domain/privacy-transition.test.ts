import { expect, test } from "vitest"
import { canTransitionPrivacyRequest } from "@open-base/core/compliance/privacy/domain/privacy-transition"

test("対応済みと一部の対応は対応中からだけ進め、終えた請求からは進めない", () => {
  expect(canTransitionPrivacyRequest("received", "verifying")).toBe(true)
  expect(canTransitionPrivacyRequest("received", "responded")).toBe(false)
  expect(canTransitionPrivacyRequest("verifying", "partially_responded")).toBe(false)
  expect(canTransitionPrivacyRequest("in_progress", "responded")).toBe(true)
  expect(canTransitionPrivacyRequest("received", "refused")).toBe(true)
  expect(canTransitionPrivacyRequest("in_progress", "in_progress")).toBe(true)
  for (const final of ["responded", "partially_responded", "refused", "withdrawn"] as const) {
    expect(canTransitionPrivacyRequest(final, final)).toBe(false)
    expect(canTransitionPrivacyRequest(final, "in_progress")).toBe(false)
  }
})
