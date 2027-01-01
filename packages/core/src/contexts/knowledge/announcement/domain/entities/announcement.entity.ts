import {
  type ApplicationError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
} from "@open-base/core/lib/errors"
import type { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

/** 掲載した日に固定した対象者。アカウントの無い従業員も対象者に入り、通知だけが届かない。 */
type Recipient = { employee_id: string; account_id: string | null }

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: AnnouncementChangeValue
  /** 掲載した日（会社の暦日）。掲載の開始日で、後から変えない。 */
  publishedOn: string | null
  /** 確認の対象になる本文の版。掲載と、題名か本文を変えた訂正の版。 */
  contentRevision: number | null
  recipients: Recipient[] | null
}>

/**
 * 告知の版。下書きは何度でも直せ、掲載した日の在籍と所属で決めた対象者を版に固定する。掲載した後の
 * 訂正は題名、本文、終了日だけを変え、題名か本文を変えると確認の対象の版が新しくなる。取り下げた告知には
 * 版を足せない。
 */
export class AnnouncementEntity {
  /** 一つの告知の対象者を一度に固定する上限。通知と確認の記録を一つのバッチで扱える数に抑える。 */
  static readonly MAX_RECIPIENTS = 1000

  readonly version
  readonly publishedOn
  readonly contentRevision
  readonly recipients

  constructor(props: Props) {
    this.version = props.version
    this.publishedOn = props.publishedOn
    this.contentRevision = props.contentRevision
    this.recipients = props.recipients

    if (
      this.recipients !== null &&
      (this.recipients.length < 1 || this.recipients.length > AnnouncementEntity.MAX_RECIPIENTS)
    ) {
      throw new Error("invalid announcement recipients")
    }

    Object.freeze(this)
  }

  static open(command: AnnouncementChangeValue): AnnouncementEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("announcement_revision_conflict")
    }

    return command.change.type === "drafted"
      ? AnnouncementEntity.draft(command)
      : new ConflictError("invalid_announcement_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    switch (this.version.change.type) {
      case "drafted":
      case "revised":
        return "draft"
      case "published":
      case "amended":
        return "published"
      case "withdrawn":
        return "withdrawn"
    }
  }

  /** この版を足したときに知らせる理由。掲載と、確認を取り直す訂正だけで知らせる。 */
  get notification(): "published" | "amended" | null {
    if (this.status !== "published" || this.contentRevision !== this.revision) {
      return null
    }

    return this.version.change.type === "published" ? "published" : "amended"
  }

  /** 掲載や本文訂正の通知は回数に含めず、同じ本文の版についての督促だけを数える。 */
  checkReminder(count: number, lastSentAt: string | null, now: Date) {
    const policy = this.version.reminder_policy

    if (policy?.max_count !== undefined && count >= policy.max_count) {
      return new TooManyRequestsError("announcement_reminder_limit")
    }

    if (
      policy?.min_interval_minutes !== undefined &&
      lastSentAt !== null &&
      !(now.getTime() - Date.parse(lastSentAt) >= policy.min_interval_minutes * 60000)
    ) {
      return new TooManyRequestsError("announcement_reminder_too_soon")
    }

    return null
  }

  /** 掲載時は全対象者、本文の訂正時は過去の版を確認済みの対象者に通知する。 */
  publication(acknowledged: readonly { employee_id: string }[]) {
    if (this.notification === null || this.recipients === null) {
      return null
    }

    const accounts = new Map(
      this.recipients.map((recipient) => [recipient.employee_id, recipient.account_id]),
    )

    const employees =
      this.notification === "published"
        ? [...accounts.keys()]
        : [...new Set(acknowledged.map((item) => item.employee_id))]

    return {
      kind: this.notification,
      announcementId: this.id,
      title: this.version.title,
      accountIds: employees.flatMap((employeeId) => accounts.get(employeeId) ?? []),
    }
  }

  /** 次の版。`recipients` は掲載するときだけ合成側が解決して渡す。 */
  change(
    command: AnnouncementChangeValue,
    context: Readonly<{ today: string; recipients: readonly Recipient[] | null }>,
  ): AnnouncementEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    if (this.status === "withdrawn") {
      return new ConflictError("announcement_withdrawn")
    }

    if (command.id !== this.id) {
      return new ConflictError("invalid_announcement_transition")
    }

    if (command.change.type === "withdrawn") {
      return command.hasSameContent(this.version)
        ? new AnnouncementEntity({
            version: command,
            publishedOn: this.publishedOn,
            contentRevision: this.contentRevision,
            recipients: this.recipients,
          })
        : new ConflictError("invalid_announcement_transition")
    }

    if (this.status === "published") {
      return this.amend(command, context.today)
    }

    if (command.change.type === "revised") {
      return AnnouncementEntity.draft(command)
    }

    if (command.change.type !== "published" || !context.recipients?.length) {
      return new ConflictError("invalid_announcement_transition")
    }

    if (command.ends_on < context.today) {
      return new ConflictError("announcement_ended")
    }

    return new AnnouncementEntity({
      version: command,
      publishedOn: context.today,
      contentRevision: command.revision,
      recipients: [...context.recipients],
    })
  }

  /** 掲載の期間の中か。開始日と終了日を含む。 */
  isOnDisplay(today: string) {
    return (
      this.status === "published" &&
      this.publishedOn !== null &&
      this.publishedOn <= today &&
      today <= this.version.ends_on
    )
  }

  /**
   * 確認を記録できない理由。対象者でない人には告知が有るかどうかも見せないため、見つからないと同じ理由にする。
   * 確認するのは最新の本文の版で、訂正の後は前の版を確認しても記録しない。
   */
  acknowledgmentFailure(
    input: Readonly<{ revision: number; employeeId: string; today: string }>,
  ): ApplicationError | null {
    if (
      this.status !== "published" ||
      !this.recipients?.some((recipient) => recipient.employee_id === input.employeeId)
    ) {
      return new NotFoundError("announcement_not_found")
    }

    return this.receiptFailure(input)
  }

  /**
   * 未確認の人へ知らせる相手。最新の本文の版を確認していない対象者のうち、通知を受けられるアカウントを持つ人。
   */
  pendingRecipients(
    input: Readonly<{ revision: number; today: string; acknowledged: ReadonlySet<string> }>,
  ): Recipient[] | ApplicationError {
    if (this.status !== "published" || !this.recipients) {
      return new NotFoundError("announcement_not_found")
    }

    const failure = this.receiptFailure(input)

    if (failure) {
      return failure
    }

    const pending = this.recipients.filter(
      (recipient) =>
        recipient.account_id !== null && !input.acknowledged.has(recipient.employee_id),
    )

    return pending.length ? pending : new ConflictError("no_pending_acknowledgments")
  }

  /** 掲載中の、確認が要る告知の、最新の本文の版を指していない理由。 */
  private receiptFailure(input: Readonly<{ revision: number; today: string }>) {
    if (!this.isOnDisplay(input.today)) {
      return new ConflictError("announcement_not_on_display")
    }

    if (!this.version.requires_acknowledgment) {
      return new ConflictError("acknowledgment_not_required")
    }

    if (this.contentRevision !== input.revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    return null
  }

  private amend(command: AnnouncementChangeValue, today: string) {
    if (
      command.change.type !== "amended" ||
      !command.hasSameReach(this.version) ||
      command.hasSameContent(this.version)
    ) {
      return new ConflictError("invalid_announcement_transition")
    }

    if (command.ends_on < today || command.ends_on < (this.publishedOn ?? "")) {
      return new ConflictError("announcement_ended")
    }

    return new AnnouncementEntity({
      version: command,
      publishedOn: this.publishedOn,
      contentRevision: command.hasSameText(this.version) ? this.contentRevision : command.revision,
      recipients: this.recipients,
    })
  }

  private static draft(command: AnnouncementChangeValue) {
    return new AnnouncementEntity({
      version: command,
      publishedOn: null,
      contentRevision: null,
      recipients: null,
    })
  }
}
