import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { WhistleblowingReportRevisionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report-revision.entity"
import { WhistleblowingReportRevisionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-report-revision.value"
import { WhistleblowingSubmissionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-submission.value"
import { expect, test } from "vitest"
import { WhistleblowingReportEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report.entity"
import {
  reportId,
  submissionOf,
  failureOf,
} from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"

const received = (patch: Parameters<typeof submissionOf>[0] = {}) =>
  new WhistleblowingSubmissionValue(submissionOf(patch))

test("匿名の通報は区分のほかに送った人を指す値を持たず、余分な項目は受け付けない", () => {
  const report = WhistleblowingReportEntity.receive(received())
  expect(report.identity).toEqual({ type: "anonymous" })
  expect(() =>
    WhistleblowingReportEntity.receive(
      received({ identity: { type: "anonymous", account_id: crypto.randomUUID() } as never }),
    ),
  ).toThrow()
  expect(() => WhistleblowingReportEntity.receive(received({ session_id: "x" } as never))).toThrow()
})

test("記名の通報は書かれた名前と連絡先をそのまま残し、人事の発令は識別子だけを持つ", () => {
  const action = crypto.randomUUID()
  const report = WhistleblowingReportEntity.receive(
    received({
      identity: { type: "named", name: " Invented Name ", contact: "you@example.com" },
      personnel_action_ids: [action],
    }),
  )
  expect(report.identity).toEqual({
    type: "named",
    name: " Invented Name ",
    contact: "you@example.com",
  })
  expect(report.personnelActionIds).toEqual([action])
  expect(() =>
    WhistleblowingReportEntity.receive(received({ personnel_action_ids: [action, action] })),
  ).toThrow()
})

test("通報の版は人の本人だけが足し、同じ状態を続けて記録しない", () => {
  const fields = {
    id: reportId,
    expected_revision: 0,
    status: "investigating" as const,
    outcome: null,
    reason: "Started.",
  }
  const revision = new WhistleblowingReportRevisionValue(fields)
  expect(
    WhistleblowingReportRevisionEntity.record(revision, {
      current: "received",
      decidedByHuman: true,
    }),
  ).toBeInstanceOf(WhistleblowingReportRevisionEntity)
  expect(
    failureOf(
      WhistleblowingReportRevisionEntity.record(revision, {
        current: "received",
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_handler_required"])
  expect(
    failureOf(
      WhistleblowingReportRevisionEntity.record(revision, {
        current: "investigating",
        decidedByHuman: true,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_status_unchanged"])
  expect(() =>
    WhistleblowingReportRevisionEntity.record(
      new WhistleblowingReportRevisionValue({ ...fields, status: "closed" }),
      { current: "investigating", decidedByHuman: true },
    ),
  ).toThrow()
})

test("通報の冪等キーの期限は受付日と翌日を過ぎた暦日とする", () => {
  expect(WhistleblowingReportEntity.keyExpiresOn("2028-02-28")).toBe("2028-03-01")
  expect(WhistleblowingReportEntity.keyExpiresOn("2027-12-31")).toBe("2028-01-02")
})
