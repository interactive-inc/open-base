import { expect, test } from "vitest"
import { canTransitionInquiry } from "@open-base/core/support/inquiry/domain/inquiry-transition"

test("新規と再開からは対応、返事待ち、解決、終了へ進め、終了からは再開だけができる", () => {
  for (const from of ["new", "reopened"] as const)
    for (const to of ["in_progress", "waiting_on_customer", "resolved", "closed"] as const)
      expect(canTransitionInquiry(from, to)).toBe(true)
  expect(canTransitionInquiry("closed", "reopened")).toBe(true)
  expect(canTransitionInquiry("closed", "in_progress")).toBe(false)
  expect(canTransitionInquiry("closed", "closed")).toBe(false)
  expect(canTransitionInquiry("resolved", "reopened")).toBe(true)
  expect(canTransitionInquiry("resolved", "in_progress")).toBe(false)
  expect(canTransitionInquiry("in_progress", "new")).toBe(false)
  expect(canTransitionInquiry("in_progress", "reopened")).toBe(false)
  expect(canTransitionInquiry("waiting_on_customer", "waiting_on_customer")).toBe(true)
})
