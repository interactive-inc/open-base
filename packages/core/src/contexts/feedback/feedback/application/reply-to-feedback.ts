import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { FeedbackReplyEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-reply.entity"
import type { FeedbackReplyRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-reply.repository"
import type { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import type { PrepareFeedbackNotice } from "@open-base/core/feedback/feedback/domain/values/prepare-feedback-notice.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  feedbackRepository: FeedbackRepository
  replyRepository: FeedbackReplyRepository
}>

type Props = Readonly<{
  id: string
  feedback_id: string
  body: string
  key: string
  writer: Readonly<{ accountId: string; canReadAll: boolean }>
  /** 報告した人への通知。入口が渡す。 */
  prepareNotice: PrepareFeedbackNotice
}>

/**
 * 報告に返信を一件足す。報告した人と、全員の報告を読める人だけが返信でき、ほかの人には無い報告として返す。同じ冪等キーの再送は
 * 保存済みの返信を返す。
 */
export class ReplyToFeedback {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const reply = FeedbackReplyEntity.write({
      id: props.id,
      feedbackId: props.feedback_id,
      body: props.body,
    })

    if (reply instanceof ApplicationError) {
      return reply
    }

    const loaded = await this.deps.replyRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.equals(reply)
        ? { id: reply.id, revision: 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const reporterAccountId = await this.deps.feedbackRepository.visibleReporter(
      props.feedback_id,
      props.writer,
    )

    if (!reporterAccountId) {
      return new NotFoundError("feedback_not_found")
    }

    if (loaded.existing) {
      return new ConflictError("feedback_reply_exists")
    }

    const notice = await props.prepareNotice({
      reporter: reporterAccountId,
      feedbackId: reply.feedbackId,
      change: "replied",
      version: reply.id,
    })

    if (notice instanceof ApplicationError) {
      return notice
    }

    return this.deps.replyRepository.save(
      new FeedbackReplyEntity({
        id: reply.id,
        feedbackId: reply.feedbackId,
        body: reply.body,
        reporterAccountId,
      }),
      props.key,
      notice,
    )
  }
}
