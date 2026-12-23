import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { type InquiryStatus } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import { InquiryTransitionService } from "@open-base/core/support/inquiry/domain/services/inquiry-transition.service"
import { individualNumberRules } from "@open-base/core/support/inquiry/lib/individual-number-rules"

const inquiryTransitionService = new InquiryTransitionService()

/** 版の自由記述。台帳にいない相手の名前と住所を含む。 */
function freeTexts(command: InquiryChangeValue) {
  const texts = [command.subject, command.body, command.reason]
  if (command.requester.type === "unknown") {
    texts.push(command.requester.name, command.requester.address ?? "")
  }
  return texts
}

/** 前の版のうち、次の版を決めるのに使う項目。消去した問い合わせでは件名と内容が null になる。 */
type PreviousVersion = Readonly<{
  id: string
  expected_revision: number
  subject: string | null
  body: string | null
  channel: string
  received_at: string
  requester: object
  assignee_id: string | null
  status: InquiryStatus
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  subject: string
  body: string
  channel: "other" | "email" | "in_person" | "phone" | "form" | "chat"
  receivedAt: string
  requester:
    | { type: "person"; person_id: string; contact_id: string | null }
    | { type: "organization"; organization_id: string }
    | { type: "counterparty"; counterparty_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "unknown"; name: string; address: string | null; corporate_number: string | null }
  customerType: "consumer" | "business" | null
  assigneeId: string | null
  status: InquiryStatus
  reason: string
  assigneeChanged: boolean
}>

/**
 * 問い合わせの版。最初の版は新規（new）で受け付け、件名、内容、経路、受け付けた日時、相手は変えない。状態は
 * `canTransitionInquiry` の範囲で進める。担当者が変わった版は、合成側がSystemの主体を確かめる。自由記述に個人番号に
 * 見える並びがあれば受け付けない。
 */
export class InquiryEntity {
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
  readonly assigneeChanged

  private constructor(props: Props) {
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
    this.assigneeChanged = props.assigneeChanged
    Object.freeze(this)
  }

  static change(
    previous: PreviousVersion | null,
    input: InquiryChangeValue,
    now: Date,
  ): InquiryEntity | ConflictError | UnprocessableError {
    const next = new InquiryChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("inquiry_revision_conflict")
    }

    if (freeTexts(next).some(individualNumberRules.containsIndividualNumber)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (!previous) {
      if (next.status !== "new") {
        return new ConflictError("inquiry_status_invalid")
      }

      if (Date.parse(next.received_at) > now.getTime()) {
        return new ConflictError("inquiry_received_in_future")
      }

      return new InquiryEntity({
        id: next.id,
        baseRevision: next.expected_revision,
        subject: next.subject,
        body: next.body,
        channel: next.channel,
        receivedAt: next.received_at,
        requester: next.requester,
        customerType: next.customer_type,
        assigneeId: next.assignee_id,
        status: next.status,
        reason: next.reason,
        assigneeChanged: next.assignee_id !== null,
      })
    }

    if (
      previous.id !== next.id ||
      previous.subject !== next.subject ||
      previous.body !== next.body ||
      previous.channel !== next.channel ||
      previous.received_at !== next.received_at ||
      JSON.stringify(previous.requester) !== JSON.stringify(next.requester)
    ) {
      return new ConflictError("inquiry_content_fixed")
    }

    if (!inquiryTransitionService.canTransitionInquiry(previous.status, next.status)) {
      return new ConflictError("inquiry_transition_invalid")
    }

    return new InquiryEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      subject: next.subject,
      body: next.body,
      channel: next.channel,
      receivedAt: next.received_at,
      requester: next.requester,
      customerType: next.customer_type,
      assigneeId: next.assignee_id,
      status: next.status,
      reason: next.reason,
      assigneeChanged: next.assignee_id !== null && next.assignee_id !== previous.assignee_id,
    })
  }
}
