import { expect, test } from "vitest"
import { InquiryTransitionService } from "@open-base/core/support/inquiry/domain/services/inquiry-transition.service"

const inquiryTransitionService = new InquiryTransitionService()

test("新規と再開からは対応、返事待ち、解決、終了へ進め、終了からは再開だけができる", () => {
  for (const from of ["new", "reopened"] as const) {
    for (const to of ["in_progress", "waiting_on_customer", "resolved", "closed"] as const) {
      expect(inquiryTransitionService.canTransitionInquiry(from, to)).toBe(true)
    }
  }
  expect(inquiryTransitionService.canTransitionInquiry("closed", "reopened")).toBe(true)
  expect(inquiryTransitionService.canTransitionInquiry("closed", "in_progress")).toBe(false)
  expect(inquiryTransitionService.canTransitionInquiry("closed", "closed")).toBe(false)
  expect(inquiryTransitionService.canTransitionInquiry("resolved", "reopened")).toBe(true)
  expect(inquiryTransitionService.canTransitionInquiry("resolved", "in_progress")).toBe(false)
  expect(inquiryTransitionService.canTransitionInquiry("in_progress", "new")).toBe(false)
  expect(inquiryTransitionService.canTransitionInquiry("in_progress", "reopened")).toBe(false)
  expect(
    inquiryTransitionService.canTransitionInquiry("waiting_on_customer", "waiting_on_customer"),
  ).toBe(true)
})
