import { z } from "zod"
import {
  invoiceApplicationNumberSchema,
  invoiceCounterpartySchema,
  invoiceDateSchema,
  invoiceExpectedRevisionSchema,
  invoiceMinorSchema,
  invoiceNoteSchema,
  invoiceRevisionSchema,
  invoiceTextSchema,
} from "@open-base/core/accounting/invoice/domain/schemas/invoice-field.schema"

const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/**
 * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
 * 業務context同士は依存しないため、ここでは形だけを確かめる。
 */
const lineTax = z.strictObject({
  category: token,
  taxed_on: invoiceDateSchema,
  date_basis: token,
  transitional: z.record(token, z.string().min(1).max(40)).nullable(),
})

/**
 * 請求書の一行。取引の内容、数量、単価、値引きと、その差の金額を持つ。金額は税抜か税込かを請求書の
 * `price_basis` で決める。`order_line` は受注の明細の番号（1から）で、受注から作る請求書だけが持つ。
 */
export const invoiceLineSchema = z
  .strictObject({
    description: invoiceTextSchema,
    quantity: z.number().int().positive().max(1000000),
    unit_minor: invoiceMinorSchema,
    discount_minor: invoiceMinorSchema,
    amount_minor: invoiceMinorSchema,
    tax: lineTax,
    order_line: z.number().int().min(1).max(50).nullable(),
  })
  .refine(
    (line) =>
      BigInt(line.quantity) * BigInt(line.unit_minor) - BigInt(line.discount_minor) ===
      BigInt(line.amount_minor),
    "invoice line amount mismatch",
  )
export type InvoiceLine = z.infer<typeof invoiceLineSchema>

/**
 * 請求書の元になった取引。受注は明細の番号で、契約は版と請求する期間で指す。どちらも各台帳の公開操作で、
 * 版の追記と同じバッチで確かめる。
 */
const basis = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("order"), order_id: z.uuid() }),
  z.strictObject({
    type: z.literal("contract"),
    contract_id: z.uuid(),
    contract_revision: invoiceRevisionSchema,
    period: z
      .strictObject({ starts_on: invoiceDateSchema, ends_on: invoiceDateSchema })
      .refine((value) => value.starts_on <= value.ends_on, "period ends before it starts"),
  }),
])

/**
 * 請求書を送る相手の連絡先。取引先の主体（社外の人物か組織）の連絡先の識別子と版で指し、合成側が連絡先の公開操作で
 * 主体のものであることを版の追記と同じバッチで確かめる。交付した版で固定し、受け手の名称は取引先の名称の写しのまま
 * 持つ。
 */
const contact = z.strictObject({ id: z.uuid(), revision: invoiceRevisionSchema })

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("issued"), application_number: invoiceApplicationNumberSchema }),
  z.strictObject({ type: z.literal("voided"), application_number: invoiceApplicationNumberSchema }),
  z.strictObject({ type: z.literal("discarded") }),
])

const STATUS_OF = {
  drafted: "draft",
  revised: "draft",
  issued: "issued",
  voided: "voided",
  discarded: "discarded",
} as const

/**
 * 請求書の一つの版。`kind` が `invoice` なら適格請求書、`return` なら返品や値引きの返還の請求書。
 * `original` は、返還の請求書では交付した元の請求書を、請求書では取り消した請求書を修正して交付し直す
 * ときの元の請求書を指す。下書きを足し、訂正し、承認を受けた版を交付するか、下書きを取り消す。
 * 交付した請求書は承認を受けて取り消す。`contact` は送る相手の連絡先の版で、交付した版から変えない。
 */
export const invoiceFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: invoiceExpectedRevisionSchema,
  kind: z.enum(["invoice", "return"]),
  original: z.strictObject({ invoice_id: z.uuid() }).nullable(),
  basis: basis.nullable(),
  counterparty: invoiceCounterpartySchema,
  /** 以前の版は持たないため、省いたときは連絡先を指さない。 */
  contact: contact.nullable().default(null),
  issued_on: invoiceDateSchema,
  due_on: invoiceDateSchema.nullable(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  lines: z.array(invoiceLineSchema).min(1).max(1000),
  note: invoiceNoteSchema.nullable(),
  status: z.enum(["draft", "issued", "voided", "discarded"]),
  change,
  reason: invoiceNoteSchema,
})
type InvoiceFields = z.infer<typeof invoiceFieldsSchema>

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `InvoiceEntity` が持つ。 */
export function isConsistentInvoice(invoice: InvoiceFields) {
  const ordered = invoice.lines.flatMap((line) =>
    line.order_line === null ? [] : [line.order_line],
  )
  const byOrder = invoice.basis?.type === "order"
  const kind =
    invoice.kind === "invoice"
      ? invoice.due_on !== null && invoice.issued_on <= invoice.due_on
      : invoice.original !== null &&
        invoice.basis === null &&
        invoice.due_on === null &&
        invoice.lines.every((line) => line.tax.date_basis === "original_sale")
  return (
    kind &&
    (byOrder ? ordered.length > 0 : ordered.length === 0) &&
    new Set(ordered).size === ordered.length &&
    STATUS_OF[invoice.change.type] === invoice.status
  )
}

export const invoiceCommandSchema = invoiceFieldsSchema.refine(
  isConsistentInvoice,
  "inconsistent invoice",
)
export type InvoiceCommand = z.infer<typeof invoiceCommandSchema>
