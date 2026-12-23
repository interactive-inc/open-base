import { type ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AnnouncementRecipient } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

/** 確認の可否を決めるのに使う、告知の最新の版の項目。 */
type Announcement = Readonly<{
  status: "draft" | "published" | "withdrawn"
  published_on: string | null
  ends_on: string
  requires_acknowledgment: boolean
  content_revision: number | null
  recipients: readonly AnnouncementRecipient[] | null
}>

export class AnnouncementAcknowledgmentService {
  /** 掲載の期間の中か。開始日と終了日を含む。 */
  isOnDisplay(announcement: Announcement, today: string) {
    return (
      announcement.status === "published" &&
      announcement.published_on !== null &&
      announcement.published_on <= today &&
      today <= announcement.ends_on
    )
  }

  /**
   * 確認を記録できない理由。対象者でない人には告知が有るかどうかも見せないため、見つからないと同じ理由にする。
   * 確認するのは最新の本文の版で、訂正の後は前の版を確認しても記録しない。
   */
  acknowledgmentFailure(
    latest: Announcement | null,
    input: Readonly<{ revision: number; employeeId: string; today: string }>,
  ): ApplicationError | null {
    if (
      latest?.status !== "published" ||
      !latest.recipients?.some((recipient) => recipient.employee_id === input.employeeId)
    ) {
      return new NotFoundError("announcement_not_found")
    }

    if (!this.isOnDisplay(latest, input.today)) {
      return new ConflictError("announcement_not_on_display")
    }

    if (!latest.requires_acknowledgment) {
      return new ConflictError("acknowledgment_not_required")
    }

    if (latest.content_revision !== input.revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    return null
  }

  /**
   * 未確認の人へ知らせる相手。最新の本文の版を確認していない対象者のうち、通知を受けられるアカウントを持つ人。
   */
  pendingRecipients(
    latest: Announcement | null,
    input: Readonly<{ revision: number; today: string; acknowledged: ReadonlySet<string> }>,
  ): AnnouncementRecipient[] | ApplicationError {
    if (latest?.status !== "published" || !latest.recipients) {
      return new NotFoundError("announcement_not_found")
    }

    if (!this.isOnDisplay(latest, input.today)) {
      return new ConflictError("announcement_not_on_display")
    }

    if (!latest.requires_acknowledgment) {
      return new ConflictError("acknowledgment_not_required")
    }

    if (latest.content_revision !== input.revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    const pending = latest.recipients.filter(
      (recipient) =>
        recipient.account_id !== null && !input.acknowledged.has(recipient.employee_id),
    )

    return pending.length ? pending : new ConflictError("no_pending_acknowledgments")
  }
}
