import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  labelRepository: FeedbackLabelRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
}>

/** ラベルを消す。付けていた報告と返信は残り、ラベルだけが外れて見える。再送は無いラベルとして返す。 */
export class DeleteFeedbackLabel {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.labelRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new NotFoundError("feedback_label_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("feedback_label_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
