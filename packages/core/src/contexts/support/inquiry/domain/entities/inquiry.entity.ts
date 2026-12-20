import {
  inquiryCommandSchema,
  type InquiryCommand,
  type StoredInquiry,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { canTransitionInquiry } from "@open-base/core/support/inquiry/domain/inquiry-transition"
import { containsIndividualNumber } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

export type InquiryFailure =
  | "inquiry_revision_conflict"
  | "inquiry_content_fixed"
  | "inquiry_status_invalid"
  | "inquiry_transition_invalid"
  | "inquiry_received_in_future"
  | "inquiry_individual_number_detected"

/** 版の自由記述。台帳にいない相手の名前と住所を含む。 */
function freeTexts(command: InquiryCommand) {
  const texts = [command.subject, command.body, command.reason]
  if (command.requester.type === "unknown")
    texts.push(command.requester.name, command.requester.address ?? "")
  return texts
}

/**
 * 問い合わせの版。最初の版は新規（new）で受け付け、件名、内容、経路、受け付けた日時、相手は変えない。状態は
 * `canTransitionInquiry` の範囲で進める。担当者が変わった版は、合成側がSystemの主体を確かめる。自由記述に個人番号に
 * 見える並びがあれば受け付けない。
 */
export class InquiryEntity {
  private constructor(
    readonly snapshot: Readonly<InquiryCommand>,
    /** 前の版から担当者が変わり、新しい担当者がいるか。 */
    readonly assigneeChanged: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: StoredInquiry | null,
    input: InquiryCommand,
    now: Date,
  ): InquiryEntity | InquiryFailure {
    const next = Object.freeze(inquiryCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "inquiry_revision_conflict"
    if (freeTexts(next).some(containsIndividualNumber)) return "inquiry_individual_number_detected"
    if (!previous) {
      if (next.status !== "new") return "inquiry_status_invalid"
      if (Date.parse(next.received_at) > now.getTime()) return "inquiry_received_in_future"
      return new InquiryEntity(next, next.assignee_id !== null)
    }
    if (
      previous.id !== next.id ||
      previous.subject !== next.subject ||
      previous.body !== next.body ||
      previous.channel !== next.channel ||
      previous.received_at !== next.received_at ||
      JSON.stringify(previous.requester) !== JSON.stringify(next.requester)
    )
      return "inquiry_content_fixed"
    if (!canTransitionInquiry(previous.status, next.status)) return "inquiry_transition_invalid"
    return new InquiryEntity(
      next,
      next.assignee_id !== null && next.assignee_id !== previous.assignee_id,
    )
  }
}
