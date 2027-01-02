import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ChangeFeedback } from "@open-base/core/feedback/feedback/application/change-feedback"
import { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"
import { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import { reportOf, savedOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

type Saved = ReturnType<typeof savedOf>

function setup(state: { latest?: Saved; replay?: Saved; areLabelsKnown?: boolean }) {
  const saved: FeedbackEntity[] = []
  const entityOf = (fields?: Saved) => (fields ? new FeedbackEntity(fields) : null)
  const changeFeedback = new ChangeFeedback(unitContext, {
    feedbackRepository: repositoryFake(FeedbackRepository, {
      load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
      save: async (feedback: FeedbackEntity) => {
        saved.push(feedback)
        return { id: feedback.id, revision: feedback.revision }
      },
    }),
    labelRepository: repositoryFake(FeedbackLabelRepository, {
      areKnown: async () => state.areLabelsKnown ?? true,
    }),
  })
  return { saved, changeFeedback }
}

const latest = savedOf(reportOf())
const change = {
  id: latest.id,
  expected_revision: 1,
  status: "closed",
  key: "key",
  prepareNotice: async () => [],
} as const

test("無い報告、古い版、無いラベルでは保存しない", async () => {
  for (const [state, extra, constructor, code] of [
    [{}, {}, NotFoundError, "feedback_not_found"],
    [{ latest: { ...latest, revision: 2 } }, {}, ConflictError, "feedback_revision_conflict"],
    [
      { latest, areLabelsKnown: false },
      { label_ids: [crypto.randomUUID()] },
      NotFoundError,
      "feedback_label_not_found",
    ],
  ] as const) {
    const { saved, changeFeedback } = setup(state)
    expect(await changeFeedback.execute({ ...change, ...extra })).toMatchObject({
      constructor,
      code,
    })
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は、進んだ後でも保存した版を返し、内容が違えば断る", async () => {
  const replay = { ...latest, revision: 2, status: "closed" } as const
  const { saved, changeFeedback } = setup({ replay, latest: { ...latest, revision: 3 } })
  expect(await changeFeedback.execute(change)).toEqual({ id: latest.id, revision: 2 })
  expect(await changeFeedback.execute({ ...change, status: "open" })).toMatchObject({
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})
