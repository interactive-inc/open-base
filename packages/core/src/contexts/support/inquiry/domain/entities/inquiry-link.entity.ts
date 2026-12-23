import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import type { InquiryLinkValue } from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { IndividualNumberValue } from "@open-base/core/support/inquiry/domain/values/individual-number.value"

/** 結び付けを判断する材料。人の確認かは合成側が要求の主体から決め、法人番号は組織の公開操作で読む。 */
type InquiryLinkContext = Readonly<{
  /** 結び付ける問い合わせ。台帳にいない相手だけが法人番号を名乗る。 */
  inquiry: InquiryEntity
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  confirmedByHuman: boolean
  /** 結び付け先の組織の法人番号。組織でない、または法人番号の無い組織は null。 */
  organizationCorporateNumber: string | null
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  inquiryId: string
  target: { type: "person"; person_id: string } | { type: "organization"; organization_id: string }
  basis: "human_confirmed" | "corporate_number_match"
  evidence: "other" | "meeting" | "document" | "reply" | "call" | "corporate_number"
  status: "proposed" | "withdrawn" | "confirmed" | "rejected"
  /** 消去した問い合わせでは null。 */
  reason: string | null
}>

/**
 * 台帳にいない相手の結び付け。最初の版は提案か確定で、提案は確定か却下へ、確定は取り下げだけへ進める。確定は、
 * 人の本人が確かめた根拠（human_confirmed）か、名乗った法人番号と組織の法人番号の一致（corporate_number_match）に
 * 限る。人の代理のAIは提案と却下と取り下げだけができる。問い合わせ、結び付け先、根拠は最初の版から変えない。
 */
export class InquiryLinkEntity {
  private static readonly NEXT: Readonly<Record<Props["status"], readonly Props["status"][]>> = {
    proposed: ["confirmed", "rejected"],
    confirmed: ["withdrawn"],
    rejected: [],
    withdrawn: [],
  }

  readonly id
  readonly baseRevision
  readonly inquiryId
  readonly target
  readonly basis
  readonly evidence
  readonly status
  readonly reason

  constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.inquiryId = props.inquiryId
    this.target = props.target
    this.basis = props.basis
    this.evidence = props.evidence
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版。提案か確定に限る。 */
  static open(
    command: InquiryLinkValue,
    context: InquiryLinkContext,
  ): InquiryLinkEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== 0) {
      return new ConflictError("inquiry_link_revision_conflict")
    }

    if (IndividualNumberValue.findIn(command.reason)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    const next = InquiryLinkEntity.from(command)

    if (next.status !== "proposed" && next.status !== "confirmed") {
      return new ConflictError("inquiry_link_transition_invalid")
    }

    return next.check(context) ?? next
  }

  change(
    command: InquiryLinkValue,
    context: InquiryLinkContext,
  ): InquiryLinkEntity | ConflictError | UnprocessableError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inquiry_link_revision_conflict")
    }

    if (IndividualNumberValue.findIn(command.reason)) {
      return new UnprocessableError("inquiry_individual_number_detected")
    }

    const next = InquiryLinkEntity.from(command)

    if (
      next.id !== this.id ||
      next.inquiryId !== this.inquiryId ||
      next.basis !== this.basis ||
      next.evidence !== this.evidence ||
      !sameJson(next.target, this.target)
    ) {
      return new ConflictError("inquiry_link_subject_fixed")
    }

    if (!InquiryLinkEntity.NEXT[this.status].includes(next.status)) {
      return new ConflictError("inquiry_link_transition_invalid")
    }

    return next.check(context) ?? next
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: InquiryLinkValue) {
    return sameJson(this, InquiryLinkEntity.from(command))
  }

  /** この版を問い合わせに足せない理由。確定の版は、人の本人の確認か法人番号の一致を確かめる。 */
  private check(context: InquiryLinkContext) {
    const requester = context.inquiry.requester

    if (requester.type !== "unknown" || context.inquiry.id !== this.inquiryId) {
      return new ConflictError("inquiry_requester_not_unknown")
    }

    if (this.status !== "confirmed") {
      return null
    }

    if (this.basis === "human_confirmed") {
      return context.confirmedByHuman
        ? null
        : new ConflictError("inquiry_link_human_confirmation_required")
    }

    if (requester.corporate_number === null) {
      return new ConflictError("inquiry_link_corporate_number_missing")
    }

    return requester.corporate_number === context.organizationCorporateNumber
      ? null
      : new ConflictError("inquiry_link_corporate_number_mismatch")
  }

  private static from(command: InquiryLinkValue) {
    return new InquiryLinkEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      inquiryId: command.inquiry_id,
      target: command.target,
      basis: command.basis,
      evidence: command.evidence,
      status: command.status,
      reason: command.reason,
    })
  }
}
