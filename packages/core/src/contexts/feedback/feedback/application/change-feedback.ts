import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { FeedbackChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-change.value"
import type { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import type { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import type { PrepareFeedbackNotice } from "@open-base/core/feedback/feedback/domain/values/prepare-feedback-notice.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  feedbackRepository: FeedbackRepository
  labelRepository: FeedbackLabelRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  type?: "bug" | "request" | "question"
  status?: "open" | "closed"
  label_ids?: ReadonlyArray<string>
  key: string
  /** 報告した人への通知。入口が渡す。 */
  prepareNotice: PrepareFeedbackNotice
}>

/**
 * 管理する人が、報告の状態、種類、ラベルを替える。読んだ最新の版を前提にし、同じ冪等キーの再送は保存済みの版を返す。題と本文は
 * 替えない。
 */
export class ChangeFeedback {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new FeedbackChangeValue(omitKeys(props, ["key", "prepareNotice"]))
    const loaded = await this.deps.feedbackRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isResultOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!loaded.latest) {
      return new NotFoundError("feedback_not_found")
    }

    const feedback = loaded.latest.change(command)

    if (feedback instanceof ApplicationError) {
      return feedback
    }

    if (!(await this.deps.labelRepository.areKnown(command.label_ids ?? []))) {
      return new NotFoundError("feedback_label_not_found")
    }

    const notice = feedback.statusChanged
      ? await props.prepareNotice({
          reporter: feedback.reporterAccountId,
          feedbackId: feedback.id,
          change: feedback.status === "closed" ? "closed" : "reopened",
          version: feedback.revision,
        })
      : []

    if (notice instanceof ApplicationError) {
      return notice
    }

    return this.deps.feedbackRepository.save(feedback, props.key, notice)
  }
}
