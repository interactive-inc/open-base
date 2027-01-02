import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { FeedbackChangeValue } from "@open-base/core/feedback/feedback/domain/values/feedback-change.value"
import type { FeedbackReportValue } from "@open-base/core/feedback/feedback/domain/values/feedback-report.value"
import { PrivateTextValue } from "@open-base/core/feedback/feedback/domain/values/private-text.value"

type Props = Readonly<{
  id: string
  revision: number
  type: "bug" | "request" | "question"
  title: string
  body: string
  status: "open" | "closed"
  labelIds: ReadonlyArray<string>
  reporterAccountId: string
  statusChanged?: boolean
}>

/**
 * 使う人が出した報告。題、本文、報告した人は最初の版から変えず、種類、状態、ラベルを版で進める。終了した報告は、再開で同じ
 * 報告を続ける。
 */
export class FeedbackEntity {
  readonly id
  readonly revision
  readonly type
  readonly title
  readonly body
  readonly status
  readonly labelIds
  readonly statusChanged
  readonly reporterAccountId

  constructor(props: Props) {
    this.id = props.id
    this.revision = props.revision
    this.type = props.type
    this.title = props.title
    this.body = props.body
    this.status = props.status
    this.labelIds = props.labelIds
    this.statusChanged = props.statusChanged ?? false
    this.reporterAccountId = props.reporterAccountId
    Object.freeze(this)
  }

  /** 最初の版。形で見分けられる連絡先やURLを含む報告は受け付けない。 */
  static report(command: FeedbackReportValue, reporterAccountId: string) {
    return PrivateTextValue.findIn(command.title) || PrivateTextValue.findIn(command.body)
      ? new UnprocessableError("feedback_private_text_detected")
      : new FeedbackEntity({
          id: command.id,
          revision: 1,
          type: command.type,
          title: command.title,
          body: command.body,
          status: "open",
          labelIds: command.label_ids,
          reporterAccountId,
        })
  }

  /** 次の版。省いた項目は前の版のものを引き継ぐ。 */
  change(command: FeedbackChangeValue) {
    return command.expected_revision === this.revision
      ? new FeedbackEntity({
          id: this.id,
          title: this.title,
          body: this.body,
          reporterAccountId: this.reporterAccountId,
          revision: this.revision + 1,
          type: command.type ?? this.type,
          status: command.status ?? this.status,
          statusChanged: command.status !== undefined && command.status !== this.status,
          labelIds: command.label_ids ?? this.labelIds,
        })
      : new ConflictError("feedback_revision_conflict")
  }

  /** 読む人に見えるか。自分の報告か、全員の報告を読める人に限る。 */
  isVisibleTo(reader: Readonly<{ accountId: string; canReadAll: boolean }>) {
    return reader.canReadAll || reader.accountId === this.reporterAccountId
  }

  /** この版が、送られた報告を保存したものか。同じ依頼の再送を見分ける。 */
  isReportOf(command: FeedbackReportValue) {
    return (
      this.revision === 1 &&
      this.id === command.id &&
      this.type === command.type &&
      this.title === command.title &&
      this.body === command.body &&
      sameJson(this.labelIds, command.label_ids)
    )
  }

  /** この版が、送られた変更を保存したものか。省いた項目は比べない。 */
  isResultOf(command: FeedbackChangeValue) {
    return (
      this.id === command.id &&
      this.revision === command.expected_revision + 1 &&
      (command.type ?? this.type) === this.type &&
      (command.status ?? this.status) === this.status &&
      sameJson(command.label_ids ?? this.labelIds, this.labelIds)
    )
  }
}
