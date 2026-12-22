import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export type InquiryLinkChange = Props

export type InquiryLinkStatus = InquiryLinkChange["status"]

export type StoredInquiryLink = z.infer<typeof InquiryLinkValue.storedInquiryLinkSchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  inquiry_id: string
  target: { type: "person"; person_id: string } | { type: "organization"; organization_id: string }
  basis: "human_confirmed" | "corporate_number_match"
  evidence: "other" | "document" | "meeting" | "call" | "corporate_number" | "reply"
  status: "withdrawn" | "proposed" | "rejected" | "confirmed"
  reason: string
}>

export class InquiryLinkValue {
  readonly id
  readonly expected_revision
  readonly inquiry_id
  readonly target
  readonly basis
  readonly evidence
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = InquiryLinkValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.inquiry_id = value.inquiry_id
    this.target = value.target
    this.basis = value.basis
    this.evidence = value.evidence
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 結び付けの根拠。人の確認（human_confirmed）か、名乗った法人番号と組織の法人番号の一致（corporate_number_match）。 */
  static readonly INQUIRY_LINK_BASES = ["human_confirmed", "corporate_number_match"] as const

  /** 確認に使った材料。返信、電話、書類、面談、法人番号、その他。 */
  static readonly INQUIRY_LINK_EVIDENCE = [
    "reply",
    "call",
    "document",
    "meeting",
    "corporate_number",
    "other",
  ] as const

  /**
   * 台帳にいない相手を、後から社外の人物か組織に結び付ける記録。提案（proposed）から確定（confirmed）か却下
   * （rejected）へ進め、確定した結び付けは取り下げ（withdrawn）だけができる。確定は人の確認か法人番号の一致に限り、
   * 名前やメールアドレスの一致では確定しない。問い合わせ、結び付け先、根拠は最初の版から変えない。
   */
  private static readonly inquiryLinkObject = z.strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    inquiry_id: inquiryFieldsRules.id,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: inquiryFieldsRules.id }),
      z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    ]),
    basis: z.enum(InquiryLinkValue.INQUIRY_LINK_BASES),
    evidence: z.enum(InquiryLinkValue.INQUIRY_LINK_EVIDENCE),
    status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
    reason: inquiryFieldsRules.reason,
  })

  static readonly schema = InquiryLinkValue.inquiryLinkObject.refine(
    (value) =>
      value.basis !== "corporate_number_match" ||
      (value.target.type === "organization" && value.evidence === "corporate_number"),
    "a corporate number match links an organization with the corporate number as evidence",
  )

  /** 保存した結び付け。消去した問い合わせの記録は理由が null になる。 */
  static readonly storedInquiryLinkSchema = InquiryLinkValue.inquiryLinkObject.extend({
    reason: z.string().nullable(),
  })
}
