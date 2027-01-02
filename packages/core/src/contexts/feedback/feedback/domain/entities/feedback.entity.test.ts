import { expect, test } from "vitest"
import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"
import { FeedbackChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-change.value"
import { FeedbackReportValue } from "@open-base/core/feedback/feedback/domain/values/feedback-report.value"
import { reportOf, savedOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

test("題か本文に形で見分けられる情報があれば、報告を受け付けない", () => {
  for (const extra of [{ title: "you@example.com" }, { body: "https://example.com" }]) {
    expect(
      FeedbackEntity.report(new FeedbackReportValue(reportOf(extra)), crypto.randomUUID()),
    ).toMatchObject({ constructor: UnprocessableError, code: "feedback_private_text_detected" })
  }
})

test("変更は送った項目だけを替え、終了した報告を再開できる", () => {
  const label = crypto.randomUUID()
  const first = new FeedbackEntity(savedOf(reportOf({ label_ids: [label] })))
  const change = (revision: number, extra: object) =>
    new FeedbackChangeValue({ id: first.id, expected_revision: revision, ...extra })
  const closed = first.change(change(1, { status: "closed" })) as FeedbackEntity
  expect(first.statusChanged).toBe(false)
  expect(closed).toMatchObject({ ...first, revision: 2, status: "closed", statusChanged: true })
  expect(closed.change(change(2, { status: "closed", type: "request" }))).toMatchObject({
    statusChanged: false,
  })
  expect(closed.change(change(2, { label_ids: [] }))).toMatchObject({ statusChanged: false })
  expect(
    closed.change(change(2, { status: "open", type: "request", label_ids: [] })),
  ).toMatchObject({
    revision: 3,
    status: "open",
    statusChanged: true,
    type: "request",
    labelIds: [],
    title: first.title,
  })
  expect(closed.change(change(1, { status: "open" }))).toMatchObject({
    constructor: ConflictError,
    code: "feedback_revision_conflict",
  })
  expect(() => change(1, {})).toThrow()
})

test("自分の報告か、全員の報告を読める人にだけ見える", () => {
  const feedback = new FeedbackEntity(savedOf(reportOf()))
  const other = crypto.randomUUID()
  expect(feedback.isVisibleTo({ accountId: feedback.reporterAccountId, canReadAll: false })).toBe(
    true,
  )
  expect(feedback.isVisibleTo({ accountId: other, canReadAll: false })).toBe(false)
  expect(feedback.isVisibleTo({ accountId: other, canReadAll: true })).toBe(true)
})
