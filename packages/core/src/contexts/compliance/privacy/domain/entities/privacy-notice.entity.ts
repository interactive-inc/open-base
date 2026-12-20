import {
  privacyNoticeCommandSchema,
  type PrivacyNoticeCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"

export type PrivacyNoticeFailure =
  | "privacy_notice_revision_conflict"
  | "privacy_notice_published_in_future"

/**
 * 保有個人データの公表事項の版。版を足して改め、前の版は残す。公表した日は今日より後にしない。
 */
export class PrivacyNoticeEntity {
  private constructor(readonly snapshot: Readonly<PrivacyNoticeCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: PrivacyNoticeCommand | null,
    input: PrivacyNoticeCommand,
    today: string,
  ): PrivacyNoticeEntity | PrivacyNoticeFailure {
    const next = Object.freeze(privacyNoticeCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "privacy_notice_revision_conflict"
    if (next.published_on !== null && next.published_on > today)
      return "privacy_notice_published_in_future"
    return new PrivacyNoticeEntity(next)
  }
}
