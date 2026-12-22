import { z } from "zod"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export type InquiryHarassmentChange = Props

export type StoredInquiryHarassment = z.infer<
  typeof InquiryHarassmentValue.storedInquiryHarassmentSchema
>

type Props = Readonly<{
  id: string
  expected_revision: number
  inquiry_id: string
  raised_on: string
  raised_by_employee_id: string
  action: "flagged" | "escalated"
  escalated_to: string | null
  reason: string
}>

export class InquiryHarassmentValue {
  readonly id
  readonly expected_revision
  readonly inquiry_id
  readonly raised_on
  readonly raised_by_employee_id
  readonly action
  readonly escalated_to
  readonly reason

  constructor(props: Props) {
    const value = InquiryHarassmentValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.inquiry_id = value.inquiry_id
    this.raised_on = value.raised_on
    this.raised_by_employee_id = value.raised_by_employee_id
    this.action = value.action
    this.escalated_to = value.escalated_to
    this.reason = value.reason
    Object.freeze(this)
  }

  /**
   * カスタマーハラスメントの事案。最初の版で、申し出た日と申し出た従業員を記録する（flagged）。次の版で、設定で
   * 指定したロールへの引き上げを記録する（escalated）。引き上げた事案は戻さず、版を足さない。一つの問い合わせに
   * 事案は一つ。
   */
  private static readonly inquiryHarassmentObject = z.strictObject({
    id: inquiryFieldsRules.id,
    expected_revision: inquiryFieldsRules.revision,
    inquiry_id: inquiryFieldsRules.id,
    raised_on: inquiryFieldsRules.date,
    raised_by_employee_id: inquiryFieldsRules.id,
    action: z.enum(["flagged", "escalated"]),
    escalated_to: z.string().min(3).max(100).nullable(),
    reason: inquiryFieldsRules.reason,
  })

  static readonly schema = InquiryHarassmentValue.inquiryHarassmentObject.refine(
    (value) => (value.action === "escalated") === (value.escalated_to !== null),
    "an escalation names the role and a flag does not",
  )

  /** 保存した事案の版。消去した問い合わせの記録は理由が null になる。 */
  static readonly storedInquiryHarassmentSchema =
    InquiryHarassmentValue.inquiryHarassmentObject.extend({
      reason: z.string().nullable(),
    })
}
