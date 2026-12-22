import { z } from "zod"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"

export type InvoiceAllocation = z.infer<typeof PaymentChangeValue.allocationSchema>
type InvoicePaymentFields = z.infer<typeof PaymentChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty: { id: string; revision: number; name: string }
  received_on: string
  amount_minor: number
  method: "bank_transfer" | "cash" | "other"
  reference: string | null
  allocations: { invoice_id: string; amount_minor: number }[]
  status: "active" | "voided"
  change: { type: "recorded" } | { type: "reallocated" } | { type: "voided" }
  reason: string
}>

export class PaymentChangeValue {
  readonly id
  readonly expected_revision
  readonly counterparty
  readonly received_on
  readonly amount_minor
  readonly method
  readonly reference
  readonly allocations
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = PaymentChangeValue.schema.parse(props)
    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.counterparty = fields.counterparty
    this.received_on = fields.received_on
    this.amount_minor = fields.amount_minor
    this.method = fields.method
    this.reference = fields.reference
    this.allocations = fields.allocations
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 一件の入金を、交付した一枚の請求書に消し込む額。 */
  static readonly allocationSchema = z.strictObject({
    invoice_id: z.uuid(),
    amount_minor: invoiceFieldRules.positiveMinorSchema,
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("recorded") }),
    z.strictObject({ type: z.literal("reallocated") }),
    z.strictObject({ type: z.literal("voided") }),
  ])

  private static readonly STATUS_OF = {
    recorded: "active",
    reallocated: "active",
    voided: "voided",
  } as const

  /**
   * 入金の一つの版。受け取った日、額、方法と、請求書ごとの消し込みを持つ。一部の入金は消し込む額を
   * 請求書の残りより少なくし、複数の請求書をまとめた入金は請求書ごとに分け、払い過ぎは消し込んでいない額
   * として残す。消し込みは版を足してやり直し、誤った記録は取り消す。送金と引き落としはしない。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: invoiceFieldRules.expectedRevisionSchema,
    counterparty: invoiceFieldRules.counterpartySchema,
    received_on: invoiceFieldRules.dateSchema,
    amount_minor: invoiceFieldRules.positiveMinorSchema,
    method: z.enum(["bank_transfer", "cash", "other"]),
    reference: invoiceFieldRules.textSchema.nullable(),
    allocations: z.array(PaymentChangeValue.allocationSchema).max(100),
    status: z.enum(["active", "voided"]),
    change: PaymentChangeValue.change,
    reason: invoiceFieldRules.noteSchema,
  })

  /** 一つの版の中で成り立つ規則。消し込む額の合計は入金の額を超えず、取り消した入金は消し込まない。 */
  static isConsistent(this: void, payment: InvoicePaymentFields) {
    const ids = payment.allocations.map((allocation) => allocation.invoice_id)
    const allocated = invoiceFieldRules.sumMinor(
      payment.allocations.map((allocation) => allocation.amount_minor),
    )
    return (
      new Set(ids).size === ids.length &&
      allocated <= BigInt(payment.amount_minor) &&
      (payment.status === "active" || payment.allocations.length === 0) &&
      PaymentChangeValue.STATUS_OF[payment.change.type] === payment.status
    )
  }

  static readonly schema = PaymentChangeValue.fieldsSchema.refine(
    PaymentChangeValue.isConsistent,
    "inconsistent invoice payment",
  )
}
