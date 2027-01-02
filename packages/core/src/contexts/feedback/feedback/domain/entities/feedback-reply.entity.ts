import { UnprocessableError } from "@open-base/core/lib/errors"
import { PrivateTextValue } from "@open-base/core/feedback/feedback/domain/values/private-text.value"

type Props = Readonly<{ id: string; feedbackId: string; body: string; reporterAccountId?: string }>

/** 報告への返信の一件。追記だけで、版を足さない。終了した報告にも返信できる。 */
export class FeedbackReplyEntity {
  readonly id
  readonly feedbackId
  readonly reporterAccountId
  readonly body

  constructor(props: Props) {
    this.id = props.id
    this.feedbackId = props.feedbackId
    this.reporterAccountId = props.reporterAccountId
    this.body = props.body
    Object.freeze(this)
  }

  /** 新しい返信。報告と同じく、形で見分けられる連絡先やURLを含むものは受け付けない。 */
  static write(props: Props) {
    const body = props.body.trim()

    return PrivateTextValue.findIn(body)
      ? new UnprocessableError("feedback_private_text_detected")
      : new FeedbackReplyEntity({ id: props.id, feedbackId: props.feedbackId, body })
  }

  /** 同じ返信か。同じ依頼の再送を見分ける。 */
  equals(other: FeedbackReplyEntity) {
    return this.id === other.id && this.feedbackId === other.feedbackId && this.body === other.body
  }
}
