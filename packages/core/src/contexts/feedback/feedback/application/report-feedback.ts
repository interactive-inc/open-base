import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"
import { FeedbackReportValue } from "@open-base/core/feedback/feedback/domain/values/feedback-report.value"
import type { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import type { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  feedbackRepository: FeedbackRepository
  labelRepository: FeedbackLabelRepository
}>

type Props = Readonly<{
  id: string
  type: "bug" | "request" | "question"
  title: string
  body: string
  label_ids: ReadonlyArray<string>
  key: string
  reporterAccountId: string
}>

/**
 * 使う人の報告を一件受け付ける。同じ冪等キーの再送は保存済みの報告を返し、内容が違えば断る。同じ人が、題も本文も種類も同じ報告を
 * 開いたまま持っていれば、新しく作らずにその報告を返す。
 */
export class ReportFeedback {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new FeedbackReportValue(omitKeys(props, ["key", "reporterAccountId"]))
    const loaded = await this.deps.feedbackRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isReportOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest) {
      return new ConflictError("feedback_exists")
    }

    const feedback = FeedbackEntity.report(command, props.reporterAccountId)

    if (feedback instanceof ApplicationError) {
      return feedback
    }

    const duplicate = await this.deps.feedbackRepository.findOpenDuplicate(feedback)

    if (duplicate) {
      return { id: duplicate.id, revision: duplicate.revision }
    }

    if (!(await this.deps.labelRepository.areKnown(command.label_ids))) {
      return new NotFoundError("feedback_label_not_found")
    }

    return this.deps.feedbackRepository.save(feedback, props.key, [])
  }
}
