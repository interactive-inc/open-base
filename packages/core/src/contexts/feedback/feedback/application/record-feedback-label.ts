import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { FeedbackLabelEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback-label.entity"
import { FeedbackLabelChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-label-change.value"
import type { FeedbackLabelRepository } from "@open-base/core/feedback/feedback/infrastructure/repositories/feedback-label.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  labelRepository: FeedbackLabelRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  key: string
}>

/** ラベルを作るか、名前を変える。今あるほかのラベルと同じ名前は断る。同じ冪等キーの再送は保存済みの版を返す。 */
export class RecordFeedbackLabel {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new FeedbackLabelChangeValue(omitKeys(props, ["key"]))
    const loaded = await this.deps.labelRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isResultOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const label = loaded.latest ? loaded.latest.change(command) : FeedbackLabelEntity.open(command)

    if (label instanceof ApplicationError) {
      return label
    }

    if (await this.deps.labelRepository.isNameTaken(label)) {
      return new ConflictError("feedback_label_name_taken")
    }

    return this.deps.labelRepository.save(label, props.key)
  }
}
