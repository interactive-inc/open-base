import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { individualNumberRules } from "@open-base/core/support/inquiry/lib/individual-number-rules"

/** 前の版のうち、次の版を決めるのに使う項目。 */
type PreviousVersion = Readonly<{
  id: string
  expected_revision: number
  inquiry_id: string
  raised_on: string
  raised_by_employee_id: string
  action: "flagged" | "escalated"
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  inquiryId: string
  raisedOn: string
  raisedByEmployeeId: string
  action: "flagged" | "escalated"
  escalatedTo: string | null
  reason: string
}>

/**
 * カスタマーハラスメントの事案の版。最初の版は申し出（flagged）で、申し出た日は記録する日より後にしない。次の版は
 * 設定で指定したロールへの引き上げ（escalated）だけで、引き上げた事案には版を足さない。問い合わせ、申し出た日、
 * 申し出た従業員は最初の版から変えない。
 */
export class InquiryHarassmentEntity {
  readonly id
  readonly baseRevision
  readonly inquiryId
  readonly raisedOn
  readonly raisedByEmployeeId
  readonly action
  readonly escalatedTo
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.inquiryId = props.inquiryId
    this.raisedOn = props.raisedOn
    this.raisedByEmployeeId = props.raisedByEmployeeId
    this.action = props.action
    this.escalatedTo = props.escalatedTo
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 引き上げた版か。引き上げた事案の問い合わせは、引き上げた事案を読める人だけが見られる。 */
  get escalates() {
    return this.action === "escalated"
  }

  static change(
    previous: PreviousVersion | null,
    input: InquiryHarassmentValue,
    today: string,
    escalationRole: string | null,
  ): InquiryHarassmentEntity | ConflictError | UnprocessableError {
    const next = new InquiryHarassmentValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("inquiry_harassment_revision_conflict")
    }

    if (individualNumberRules.containsIndividualNumber(next.reason)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (
      previous &&
      (previous.id !== next.id ||
        previous.inquiry_id !== next.inquiry_id ||
        previous.raised_on !== next.raised_on ||
        previous.raised_by_employee_id !== next.raised_by_employee_id)
    ) {
      return new ConflictError("inquiry_harassment_subject_fixed")
    }

    if (
      previous
        ? previous.action !== "flagged" || next.action !== "escalated"
        : next.action !== "flagged"
    ) {
      return new ConflictError("inquiry_harassment_transition_invalid")
    }

    if (next.raised_on > today) {
      return new ConflictError("inquiry_harassment_raised_in_future")
    }

    if (next.action === "escalated") {
      if (escalationRole === null) {
        return new ConflictError("inquiry_escalation_role_unset")
      }

      if (next.escalated_to !== escalationRole) {
        return new ConflictError("inquiry_escalation_role_mismatch")
      }
    }

    return new InquiryHarassmentEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      inquiryId: next.inquiry_id,
      raisedOn: next.raised_on,
      raisedByEmployeeId: next.raised_by_employee_id,
      action: next.action,
      escalatedTo: next.escalated_to,
      reason: next.reason,
    })
  }
}
