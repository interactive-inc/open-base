import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { IndividualNumberValue } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  inquiryId: string
  raisedOn: string
  raisedByEmployeeId: string
  action: "flagged" | "escalated"
  escalatedTo: string | null
  /** 消去した問い合わせでは null。 */
  reason: string | null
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

  constructor(props: Props) {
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

  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版の申し出。 */
  static open(
    command: InquiryHarassmentValue,
    context: Readonly<{ today: string }>,
  ): InquiryHarassmentEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== 0) {
      return new ConflictError("inquiry_harassment_revision_conflict")
    }

    if (IndividualNumberValue.findIn(command.reason)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    if (command.action !== "flagged") {
      return new ConflictError("inquiry_harassment_transition_invalid")
    }

    if (command.raised_on > context.today) {
      return new ConflictError("inquiry_harassment_raised_in_future")
    }

    return InquiryHarassmentEntity.from(command)
  }

  /** 申し出に続く引き上げの版。 */
  change(
    command: InquiryHarassmentValue,
    context: Readonly<{ today: string; escalationRole: string | null }>,
  ): InquiryHarassmentEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inquiry_harassment_revision_conflict")
    }

    if (IndividualNumberValue.findIn(command.reason)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    const next = InquiryHarassmentEntity.from(command)

    if (
      next.id !== this.id ||
      next.inquiryId !== this.inquiryId ||
      next.raisedOn !== this.raisedOn ||
      next.raisedByEmployeeId !== this.raisedByEmployeeId
    ) {
      return new ConflictError("inquiry_harassment_subject_fixed")
    }

    if (this.escalates || !next.escalates) {
      return new ConflictError("inquiry_harassment_transition_invalid")
    }

    if (next.raisedOn > context.today) {
      return new ConflictError("inquiry_harassment_raised_in_future")
    }

    if (context.escalationRole === null) {
      return new ConflictError("inquiry_escalation_role_unset")
    }

    if (next.escalatedTo !== context.escalationRole) {
      return new ConflictError("inquiry_escalation_role_mismatch")
    }

    return next
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: InquiryHarassmentValue) {
    return sameJson(this, InquiryHarassmentEntity.from(command))
  }

  private static from(command: InquiryHarassmentValue) {
    return new InquiryHarassmentEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      inquiryId: command.inquiry_id,
      raisedOn: command.raised_on,
      raisedByEmployeeId: command.raised_by_employee_id,
      action: command.action,
      escalatedTo: command.escalated_to,
      reason: command.reason,
    })
  }
}
