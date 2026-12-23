import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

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

const schema = z
  .strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    inquiry_id: inquiryFieldsRules.id,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: inquiryFieldsRules.id }),
      z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    ]),
    basis: z.enum(["human_confirmed", "corporate_number_match"]),
    evidence: z.enum(["reply", "call", "document", "meeting", "corporate_number", "other"]),
    status: z.enum(["proposed", "confirmed", "rejected", "withdrawn"]),
    reason: inquiryFieldsRules.reason,
  })
  .refine(
    (value) =>
      value.basis !== "corporate_number_match" ||
      (value.target.type === "organization" && value.evidence === "corporate_number"),
    "a corporate number match links an organization with the corporate number as evidence",
  )

/**
 * 台帳にいない相手を、後から社外の人物か組織に結び付ける記録。提案（proposed）から確定（confirmed）か却下
 * （rejected）へ進め、確定した結び付けは取り下げ（withdrawn）だけができる。確定は人の確認（human_confirmed）か、
 * 名乗った法人番号と組織の法人番号の一致（corporate_number_match）に限り、名前やメールアドレスの一致では確定しない。
 * 問い合わせ、結び付け先、根拠は最初の版から変えない。
 */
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
    const value = schema.parse(props)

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
}
