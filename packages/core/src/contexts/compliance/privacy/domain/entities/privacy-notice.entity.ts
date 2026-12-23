import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PrivacyNoticeValue } from "@open-base/core/compliance/privacy/domain/values/privacy-notice.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  title: string
  body: string
  publishedOn: string | null
  reason: string
}>

/**
 * 保有個人データの公表事項の版。版を足して改め、前の版は残す。公表した日は今日より後にしない。
 */
export class PrivacyNoticeEntity {
  readonly id
  readonly baseRevision
  readonly title
  readonly body
  readonly publishedOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.title = props.title
    this.body = props.body
    this.publishedOn = props.publishedOn
    this.reason = props.reason
    Object.freeze(this)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版を作る。 */
  static open(command: PrivacyNoticeValue, today: string): PrivacyNoticeEntity | ApplicationError {
    return PrivacyNoticeEntity.next(0, command, today)
  }

  /** この版に続く版を作る。 */
  change(command: PrivacyNoticeValue, today: string): PrivacyNoticeEntity | ApplicationError {
    return PrivacyNoticeEntity.next(this.revision, command, today)
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: PrivacyNoticeValue) {
    return new PrivacyNoticeEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      title: command.title,
      body: command.body,
      publishedOn: command.published_on,
      reason: command.reason,
    })
  }

  private static next(
    baseRevision: number,
    command: PrivacyNoticeValue,
    today: string,
  ): PrivacyNoticeEntity | ApplicationError {
    if (baseRevision !== command.expected_revision) {
      return new ConflictError("privacy_notice_revision_conflict")
    }

    if (command.published_on !== null && command.published_on > today) {
      return new ConflictError("privacy_notice_published_in_future")
    }

    return PrivacyNoticeEntity.from(command)
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: PrivacyNoticeValue) {
    return sameJson(this, PrivacyNoticeEntity.from(command))
  }
}
