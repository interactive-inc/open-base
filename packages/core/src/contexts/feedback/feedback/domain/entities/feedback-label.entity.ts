import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { FeedbackLabelChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-label-change.value"

type Props = Readonly<{ version: FeedbackLabelChangeValue }>

/** 報告を分けるラベル。報告は識別子で指すので、名前を変えると、付けた全ての報告で変わる。 */
export class FeedbackLabelEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: FeedbackLabelChangeValue) {
    return command.expected_revision === 0
      ? new FeedbackLabelEntity({ version: command })
      : new ConflictError("feedback_label_revision_conflict")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 名前を変えた次の版。 */
  change(command: FeedbackLabelChangeValue) {
    return command.expected_revision === this.revision
      ? new FeedbackLabelEntity({ version: command })
      : new ConflictError("feedback_label_revision_conflict")
  }

  /** この版が、送られた依頼を保存したものか。 */
  isResultOf(command: FeedbackLabelChangeValue) {
    return sameJson(this.version, command)
  }
}
