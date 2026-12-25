import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { IndividualNumberValue } from "@open-base/core/support/inquiry/domain/values/individual-number.value"
import type { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  /** 消去した問い合わせでは、件名、内容、台帳にいない相手の法人番号のほかの項目、書いた理由が null になる。 */
  subject: string | null
  body: string | null
  channel: "other" | "email" | "in_person" | "phone" | "form" | "chat"
  receivedAt: string
  requester:
    | { type: "person"; person_id: string; contact_id: string | null }
    | { type: "organization"; organization_id: string }
    | { type: "counterparty"; counterparty_id: string }
    | { type: "employee"; employee_id: string }
    | {
        type: "unknown"
        name: string | null
        organization_name: string | null
        title: string | null
        email: string | null
        phone: string | null
        address: string | null
        corporate_number: string | null
      }
  customerType: "consumer" | "business" | null
  assigneeId: string | null
  status: InquiryChangeValue["status"]
  /** 書かなかった版では省く。 */
  reason?: string | null | undefined
}>

/**
 * 問い合わせの版。最初の版は新規（new）で受け付け、件名、内容、経路、受け付けた日時、相手は変えない。状態は
 * `NEXT` の範囲で進める。担当者が変わった版は、合成側がSystemの主体を確かめる。自由記述に個人番号に
 * 見える並びがあれば受け付けない。
 */
export class InquiryEntity {
  /**
   * 状態から進める先。同じ状態のまま担当者や相手の区分だけを変える版は、終了の間を除いて足せる。終了した問い合わせは
   * 再開だけができ、再開した後は新規と同じく進める。解決した問い合わせは、終えるか再開する。
   */
  private static readonly NEXT: Readonly<Record<Props["status"], readonly Props["status"][]>> = {
    new: ["new", "in_progress", "waiting_on_customer", "resolved", "closed"],
    in_progress: ["in_progress", "waiting_on_customer", "resolved", "closed"],
    waiting_on_customer: ["waiting_on_customer", "in_progress", "resolved", "closed"],
    resolved: ["resolved", "closed", "reopened"],
    closed: ["reopened"],
    reopened: ["reopened", "in_progress", "waiting_on_customer", "resolved", "closed"],
  }

  readonly id
  readonly baseRevision
  readonly subject
  readonly body
  readonly channel
  readonly receivedAt
  readonly requester
  readonly customerType
  readonly assigneeId
  readonly status
  readonly reason

  constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.subject = props.subject
    this.body = props.body
    this.channel = props.channel
    this.receivedAt = props.receivedAt
    this.requester = props.requester
    this.customerType = props.customerType
    this.assigneeId = props.assigneeId
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版。新規で受け付け、受け付けた日時を今より後にしない。 */
  static open(
    command: InquiryChangeValue,
    context: Readonly<{ now: Date }>,
  ): InquiryEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== 0) {
      return new ConflictError("inquiry_revision_conflict")
    }

    const inquiry = InquiryEntity.from(command)

    if (inquiry.hasIndividualNumber) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (inquiry.status !== "new") {
      return new ConflictError("inquiry_status_invalid")
    }

    if (Date.parse(inquiry.receivedAt) > context.now.getTime()) {
      return new ConflictError("inquiry_received_in_future")
    }

    return inquiry
  }

  change(command: InquiryChangeValue): InquiryEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inquiry_revision_conflict")
    }

    const next = InquiryEntity.from(command)

    if (next.hasIndividualNumber) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (!this.hasSameContent(next)) {
      return new ConflictError("inquiry_content_fixed")
    }

    if (!InquiryEntity.NEXT[this.status].includes(next.status)) {
      return new ConflictError("inquiry_transition_invalid")
    }

    return next
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: InquiryChangeValue) {
    return sameJson(this, InquiryEntity.from(command))
  }

  /** 前の版に無かった担当者を置く版か。 */
  assignsAfter(previous: InquiryEntity | null) {
    return this.assigneeId !== null && this.assigneeId !== previous?.assigneeId
  }

  /** 最初の版から変えない項目が同じか。 */
  private hasSameContent(other: InquiryEntity) {
    return (
      this.id === other.id &&
      this.subject === other.subject &&
      this.body === other.body &&
      this.channel === other.channel &&
      this.receivedAt === other.receivedAt &&
      sameJson(this.requester, other.requester)
    )
  }

  /**
   * 自由記述に個人番号に見える並びがあるか。台帳にいない相手の名前、会社名、役職、メールアドレス、住所も確かめる。電話は
   * 確かめない。国番号から続けて書いた携帯電話の番号は12桁になり、約10件に1件は検査用数字が偶然に合う。
   */
  private get hasIndividualNumber() {
    const requester =
      this.requester.type === "unknown"
        ? [
            this.requester.name,
            this.requester.organization_name,
            this.requester.title,
            this.requester.email,
            this.requester.address,
          ]
        : []

    return [this.subject, this.body, this.reason, ...requester].some(
      (text) => typeof text === "string" && IndividualNumberValue.findIn(text) !== null,
    )
  }

  private static from(command: InquiryChangeValue) {
    return new InquiryEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      subject: command.subject,
      body: command.body,
      channel: command.channel,
      receivedAt: command.received_at,
      requester: command.requester,
      customerType: command.customer_type,
      assigneeId: command.assignee_id,
      status: command.status,
      reason: command.reason,
    })
  }
}
