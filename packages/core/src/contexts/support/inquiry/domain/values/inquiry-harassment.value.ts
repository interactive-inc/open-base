import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const reason = z.string().trim().min(1).max(3000)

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

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    inquiry_id: id,
    raised_on: date,
    raised_by_employee_id: z.string().regex(/^\S{1,128}$/),
    action: z.enum(["flagged", "escalated"]),
    escalated_to: z.string().min(3).max(100).nullable(),
    reason,
  })
  .refine(
    (value) => (value.action === "escalated") === (value.escalated_to !== null),
    "an escalation names the role and a flag does not",
  )

/**
 * カスタマーハラスメントの事案。最初の版で、申し出た日と申し出た従業員を記録する（flagged）。次の版で、設定で
 * 指定したロールへの引き上げを記録する（escalated）。引き上げた事案は戻さず、版を足さない。一つの問い合わせに
 * 事案は一つ。
 */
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
    const value = schema.parse(props)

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
}
