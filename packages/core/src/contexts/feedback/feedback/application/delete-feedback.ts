import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { FeedbackRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  feedbackRepository: FeedbackRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
}>

/** 報告を全ての版と返信ごと消す。書いてはいけないことが書かれた報告の片付けに使う。再送は無い報告として返す。 */
export class DeleteFeedback {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.feedbackRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new NotFoundError("feedback_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("feedback_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
