import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ReportFeedback } from "@open-base/core/feedback/feedback/application/report-feedback"
import { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import { reportOf, savedOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

type Saved = ReturnType<typeof savedOf>
type State = { latest?: Saved; replay?: Saved; duplicate?: Saved; areLabelsKnown?: boolean }

function setup(state: State = {}) {
  const saved: FeedbackEntity[] = []
  const entityOf = (fields?: Saved) => (fields ? new FeedbackEntity(fields) : null)
  const reportFeedback = new ReportFeedback(unitContext, {
    feedbackRepository: repositoryFake(FeedbackRepository, {
      load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
      findOpenDuplicate: async () => entityOf(state.duplicate),
      save: async (feedback: FeedbackEntity) => {
        saved.push(feedback)
        return { id: feedback.id, revision: feedback.revision }
      },
    }),
    labelRepository: repositoryFake(FeedbackLabelRepository, {
      areKnown: async () => state.areLabelsKnown ?? true,
    }),
  })
  const execute = (report: ReturnType<typeof reportOf>) =>
    reportFeedback.execute({ ...report, key: "key", reporterAccountId: crypto.randomUUID() })
  return { saved, execute }
}

test("ラベルが全てあるときだけ、開いた報告として保存する", async () => {
  const report = reportOf({ label_ids: [crypto.randomUUID()] })
  const unknown = setup({ areLabelsKnown: false })
  expect(await unknown.execute(report)).toMatchObject({
    constructor: NotFoundError,
    code: "feedback_label_not_found",
  })
  expect(unknown.saved).toEqual([])
  const { saved, execute } = setup()
  expect(await execute(report)).toEqual({ id: report.id, revision: 1 })
  expect(saved).toMatchObject([{ id: report.id, status: "open", labelIds: report.label_ids }])
})

test("同じ内容の開いた報告があれば、新しく作らずにその報告を返す", async () => {
  const duplicate = savedOf(reportOf(), { revision: 3 })
  const { saved, execute } = setup({ duplicate })
  expect(await execute(reportOf())).toEqual({ id: duplicate.id, revision: 3 })
  expect(saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの報告を返し、内容が違えば断る", async () => {
  const report = reportOf()
  const { saved, execute } = setup({ replay: savedOf(report) })
  expect(await execute(report)).toEqual({ id: report.id, revision: 1 })
  expect(await execute({ ...report, body: "Other" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})

test("ほかの報告が使う識別子では保存しない", async () => {
  const report = reportOf()
  const { saved, execute } = setup({ latest: savedOf(report) })
  expect(await execute(report)).toMatchObject({ code: "feedback_exists" })
  expect(saved).toEqual([])
})
