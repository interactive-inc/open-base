import { expect, test } from "vitest"
import { UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ReplyToFeedback } from "@open-base/core/feedback/feedback/application/reply-to-feedback"
import { FeedbackReplyEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-reply.entity"
import { FeedbackReplyRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-reply.repository"
import { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"

type Fields = ConstructorParameters<typeof FeedbackReplyEntity>[0]

function setup(state: { replay?: Fields; existing?: Fields; isVisible?: boolean } = {}) {
  const saved: FeedbackReplyEntity[] = []
  const entityOf = (fields?: Fields) => (fields ? new FeedbackReplyEntity(fields) : null)
  const replyToFeedback = new ReplyToFeedback(unitContext, {
    feedbackRepository: repositoryFake(FeedbackRepository, {
      visibleReporter: async () => (state.isVisible === false ? null : crypto.randomUUID()),
    }),
    replyRepository: repositoryFake(FeedbackReplyRepository, {
      load: async () => ({ replay: entityOf(state.replay), existing: entityOf(state.existing) }),
      save: async (reply: FeedbackReplyEntity) => {
        saved.push(reply)
        return { id: reply.id, revision: 1 }
      },
    }),
  })
  return { saved, replyToFeedback }
}

const reply = { id: crypto.randomUUID(), feedback_id: crypto.randomUUID(), body: "Still stops" }
const fields = { id: reply.id, feedbackId: reply.feedback_id, body: reply.body }
const props = {
  ...reply,
  key: "key",
  writer: { accountId: crypto.randomUUID(), canReadAll: false },
  prepareNotice: async () => [],
}

test("見えない報告、使われた識別子、形で見分けられる情報を含む返信は保存しない", async () => {
  for (const [state, extra, code] of [
    [{ isVisible: false }, {}, "feedback_not_found"],
    [{ existing: fields }, {}, "feedback_reply_exists"],
    [{}, { body: "you@example.com" }, "feedback_private_text_detected"],
  ] as const) {
    const { saved, replyToFeedback } = setup(state)
    expect(await replyToFeedback.execute({ ...props, ...extra })).toMatchObject({ code })
    expect(saved).toEqual([])
  }
  const { saved, replyToFeedback } = setup()
  expect(await replyToFeedback.execute(props)).toEqual({ id: reply.id, revision: 1 })
  expect(saved).toHaveLength(1)
})

test("同じ冪等キーの再送は保存済みの返信を返し、内容か報告が違えば断る", async () => {
  const { saved, replyToFeedback } = setup({ replay: fields })
  expect(await replyToFeedback.execute(props)).toEqual({ id: reply.id, revision: 1 })
  for (const changed of [{ body: "Other" }, { feedback_id: crypto.randomUUID() }]) {
    expect(await replyToFeedback.execute({ ...props, ...changed })).toMatchObject({
      code: "idempotency_key_reused",
    })
  }
  expect(saved).toEqual([])
})

test("通知は入口が渡した組み立て方で作り、作れなければ返信も保存しない", async () => {
  const { saved, replyToFeedback } = setup()
  const error = new UnavailableError("通知を作れません", "notice_unavailable")
  const notices: unknown[] = []
  const prepareNotice = async (notice: unknown) => {
    notices.push(notice)
    return error
  }

  expect(await replyToFeedback.execute({ ...props, prepareNotice })).toBe(error)
  expect(notices).toMatchObject([{ feedbackId: reply.feedback_id, change: "replied" }])
  expect(saved).toEqual([])
})
