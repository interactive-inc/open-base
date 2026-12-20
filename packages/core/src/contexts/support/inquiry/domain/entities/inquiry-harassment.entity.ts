import {
  inquiryHarassmentCommandSchema,
  type InquiryHarassmentCommand,
  type StoredInquiryHarassment,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { containsIndividualNumber } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

export type InquiryHarassmentFailure =
  | "inquiry_harassment_revision_conflict"
  | "inquiry_harassment_subject_fixed"
  | "inquiry_harassment_transition_invalid"
  | "inquiry_harassment_raised_in_future"
  | "inquiry_escalation_role_unset"
  | "inquiry_escalation_role_mismatch"
  | "inquiry_individual_number_detected"

/**
 * カスタマーハラスメントの事案の版。最初の版は申し出（flagged）で、申し出た日は記録する日より後にしない。次の版は
 * 設定で指定したロールへの引き上げ（escalated）だけで、引き上げた事案には版を足さない。問い合わせ、申し出た日、
 * 申し出た従業員は最初の版から変えない。
 */
export class InquiryHarassmentEntity {
  private constructor(readonly snapshot: Readonly<InquiryHarassmentCommand>) {
    Object.freeze(this)
  }

  /** 引き上げた版か。引き上げた事案の問い合わせは、引き上げた事案を読める人だけが見られる。 */
  get escalates() {
    return this.snapshot.action === "escalated"
  }

  static change(
    previous: StoredInquiryHarassment | null,
    input: InquiryHarassmentCommand,
    today: string,
    escalationRole: string | null,
  ): InquiryHarassmentEntity | InquiryHarassmentFailure {
    const next = Object.freeze(inquiryHarassmentCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "inquiry_harassment_revision_conflict"
    if (containsIndividualNumber(next.reason)) return "inquiry_individual_number_detected"
    if (
      previous &&
      (previous.id !== next.id ||
        previous.inquiry_id !== next.inquiry_id ||
        previous.raised_on !== next.raised_on ||
        previous.raised_by_employee_id !== next.raised_by_employee_id)
    )
      return "inquiry_harassment_subject_fixed"
    if (
      previous
        ? previous.action !== "flagged" || next.action !== "escalated"
        : next.action !== "flagged"
    )
      return "inquiry_harassment_transition_invalid"
    if (next.raised_on > today) return "inquiry_harassment_raised_in_future"
    if (next.action === "escalated") {
      if (escalationRole === null) return "inquiry_escalation_role_unset"
      if (next.escalated_to !== escalationRole) return "inquiry_escalation_role_mismatch"
    }
    return new InquiryHarassmentEntity(next)
  }
}
