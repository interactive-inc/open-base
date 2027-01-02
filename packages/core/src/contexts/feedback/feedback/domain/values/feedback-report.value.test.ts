import { expect, test } from "vitest"
import { FeedbackReportValue } from "@open-base/core/feedback/feedback/domain/values/feedback-report.value"
import { reportOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

test("題は前後の空白を除いた一行、本文は改行を持てる", () => {
  const value = new FeedbackReportValue(reportOf({ title: " Export ", body: "one\ntwo" }))
  expect(value.title).toBe("Export")
  expect(value.body).toBe("one\ntwo")
  const label = crypto.randomUUID()
  for (const invalid of [
    { title: " " },
    { title: "one\ntwo" },
    { title: "a".repeat(161) },
    { body: " " },
    { body: "a".repeat(10001) },
    { label_ids: [label, label] },
  ]) {
    expect(() => new FeedbackReportValue(reportOf(invalid))).toThrow()
  }
})
