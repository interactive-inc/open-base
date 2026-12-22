import {
  InquiryLinkValue,
  type InquiryLinkChange,
  type InquiryLinkStatus,
  type StoredInquiryLink,
} from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { type StoredInquiry } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { individualNumberRules } from "@open-base/core/support/inquiry/lib/individual-number-rules"

export type InquiryLinkFailure =
  | "inquiry_link_revision_conflict"
  | "inquiry_link_subject_fixed"
  | "inquiry_link_transition_invalid"
  | "inquiry_requester_not_unknown"
  | "inquiry_link_human_confirmation_required"
  | "inquiry_link_corporate_number_missing"
  | "inquiry_link_corporate_number_mismatch"
  | "inquiry_individual_number_detected"

const NEXT: Readonly<Record<InquiryLinkStatus, ReadonlyArray<InquiryLinkStatus>>> = {
  proposed: ["confirmed", "rejected"],
  confirmed: ["withdrawn"],
  rejected: [],
  withdrawn: [],
}

/** 確定を判断する材料。人の確認かは合成側が要求の主体から決め、法人番号は組織の公開操作で読む。 */
export type InquiryLinkEvidence = Readonly<{
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  confirmedByHuman: boolean
  /** 結び付け先の組織の法人番号。組織でない、または法人番号の無い組織は null。 */
  organizationCorporateNumber: string | null
}>
type InquiryLinkTarget =
  | { type: "person"; person_id: string }
  | { type: "organization"; organization_id: string }

type Props = Readonly<{
  id: string
  baseRevision: number
  inquiryId: string
  target: InquiryLinkTarget
  basis: "human_confirmed" | "corporate_number_match"
  evidence: "other" | "meeting" | "document" | "reply" | "call" | "corporate_number"
  status: "proposed" | "withdrawn" | "confirmed" | "rejected"
  reason: string
}>

/**
 * 台帳にいない相手の結び付け。最初の版は提案か確定で、提案は確定か却下へ、確定は取り下げだけへ進める。確定は、
 * 人の本人が確かめた根拠（human_confirmed）か、名乗った法人番号と組織の法人番号の一致（corporate_number_match）に
 * 限る。人の代理のAIは提案と却下と取り下げだけができる。問い合わせ、結び付け先、根拠は最初の版から変えない。
 */
export class InquiryLinkEntity {
  readonly id
  readonly baseRevision
  readonly inquiryId
  readonly target
  readonly basis
  readonly evidence
  readonly status
  readonly reason

  private constructor(props: Props) {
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

  static change(
    previous: StoredInquiryLink | null,
    input: InquiryLinkChange,
    inquiry: StoredInquiry,
    evidence: InquiryLinkEvidence,
  ): InquiryLinkEntity | InquiryLinkFailure {
    const next = new InquiryLinkValue(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "inquiry_link_revision_conflict"
    if (individualNumberRules.containsIndividualNumber(next.reason))
      return "inquiry_individual_number_detected"
    if (
      previous &&
      (previous.id !== next.id ||
        previous.inquiry_id !== next.inquiry_id ||
        previous.basis !== next.basis ||
        previous.evidence !== next.evidence ||
        JSON.stringify(previous.target) !== JSON.stringify(next.target))
    )
      return "inquiry_link_subject_fixed"
    if (
      previous
        ? !NEXT[previous.status].includes(next.status)
        : !["proposed", "confirmed"].includes(next.status)
    )
      return "inquiry_link_transition_invalid"
    if (inquiry.requester.type !== "unknown" || inquiry.id !== next.inquiry_id)
      return "inquiry_requester_not_unknown"
    if (next.status === "confirmed") {
      if (next.basis === "human_confirmed" && !evidence.confirmedByHuman)
        return "inquiry_link_human_confirmation_required"
      if (next.basis === "corporate_number_match") {
        const given = inquiry.requester.corporate_number
        if (given === null) return "inquiry_link_corporate_number_missing"
        if (given !== evidence.organizationCorporateNumber)
          return "inquiry_link_corporate_number_mismatch"
      }
    }
    return new InquiryLinkEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      inquiryId: next.inquiry_id,
      target: next.target,
      basis: next.basis,
      evidence: next.evidence,
      status: next.status,
      reason: next.reason,
    })
  }
}
