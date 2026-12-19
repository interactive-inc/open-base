import { z } from "zod"
import {
  invoiceCounterpartySchema,
  invoiceDateSchema,
  invoiceExpectedRevisionSchema,
  invoiceNoteSchema,
  invoicePositiveMinorSchema,
  invoiceTextSchema,
  sumMinor,
} from "@open-base/core/accounting/invoice/domain/schemas/invoice-field.schema"

/** 一件の入金を、交付した一枚の請求書に消し込む額。 */
export const invoiceAllocationSchema = z.strictObject({
  invoice_id: z.uuid(),
  amount_minor: invoicePositiveMinorSchema,
})
export type InvoiceAllocation = z.infer<typeof invoiceAllocationSchema>

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("recorded") }),
  z.strictObject({ type: z.literal("reallocated") }),
  z.strictObject({ type: z.literal("voided") }),
])

const STATUS_OF = { recorded: "active", reallocated: "active", voided: "voided" } as const

/**
 * 入金の一つの版。受け取った日、額、方法と、請求書ごとの消し込みを持つ。一部の入金は消し込む額を
 * 請求書の残りより少なくし、複数の請求書をまとめた入金は請求書ごとに分け、払い過ぎは消し込んでいない額
 * として残す。消し込みは版を足してやり直し、誤った記録は取り消す。送金と引き落としはしない。
 */
export const invoicePaymentFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: invoiceExpectedRevisionSchema,
  counterparty: invoiceCounterpartySchema,
  received_on: invoiceDateSchema,
  amount_minor: invoicePositiveMinorSchema,
  method: z.enum(["bank_transfer", "cash", "other"]),
  reference: invoiceTextSchema.nullable(),
  allocations: z.array(invoiceAllocationSchema).max(100),
  status: z.enum(["active", "voided"]),
  change,
  reason: invoiceNoteSchema,
})
type InvoicePaymentFields = z.infer<typeof invoicePaymentFieldsSchema>

/** 一つの版の中で成り立つ規則。消し込む額の合計は入金の額を超えず、取り消した入金は消し込まない。 */
export function isConsistentInvoicePayment(payment: InvoicePaymentFields) {
  const ids = payment.allocations.map((allocation) => allocation.invoice_id)
  const allocated = sumMinor(payment.allocations.map((allocation) => allocation.amount_minor))
  return (
    new Set(ids).size === ids.length &&
    allocated <= BigInt(payment.amount_minor) &&
    (payment.status === "active" || payment.allocations.length === 0) &&
    STATUS_OF[payment.change.type] === payment.status
  )
}

export const invoicePaymentCommandSchema = invoicePaymentFieldsSchema.refine(
  isConsistentInvoicePayment,
  "inconsistent invoice payment",
)
export type InvoicePaymentCommand = z.infer<typeof invoicePaymentCommandSchema>
