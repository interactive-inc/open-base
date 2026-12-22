import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  PrivacyNoticeValue,
  type PrivacyNoticeChange,
} from "@open-base/core/compliance/privacy/domain/values/privacy-notice.value"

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

  static change(
    previous: PrivacyNoticeChange | null,
    input: PrivacyNoticeChange,
    today: string,
  ): PrivacyNoticeEntity | ApplicationError {
    const next = new PrivacyNoticeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("privacy_notice_revision_conflict")
    }

    if (next.published_on !== null && next.published_on > today) {
      return new ConflictError("privacy_notice_published_in_future")
    }

    return new PrivacyNoticeEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      title: next.title,
      body: next.body,
      publishedOn: next.published_on,
      reason: next.reason,
    })
  }
}
