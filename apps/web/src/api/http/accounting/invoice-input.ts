import { z } from "zod"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const revision = z.number().int().min(1).max(2147483647)
const expectedRevision = z.number().int().min(0).max(2147483646)
const applicationNumber = z.number().int().positive().max(2147483647)
const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/** 明細の一行。数量と単価を掛けて値引きを引いた額が金額に一致する。 */
const line = z
  .strictObject({
    description: text,
    quantity: z.number().int().positive(),
    unit_minor: minor,
    discount_minor: minor,
    amount_minor: minor,
    tax: z.strictObject({
      category: token,
      taxed_on: date,
      date_basis: token,
      transitional: z.record(token, z.string().min(1).max(40)).nullable(),
    }),
    order_line: z.number().int().min(1).nullable(),
    order_start: z.number().int().positive().optional(),
  })
  .refine(
    (value) =>
      BigInt(value.quantity) * BigInt(value.unit_minor) - BigInt(value.discount_minor) ===
      BigInt(value.amount_minor),
    "invoice line amount mismatch",
  )

const basis = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("order"), order_id: z.uuid().lowercase() }),
  z.strictObject({
    type: z.literal("contract"),
    contract_id: z.uuid().lowercase(),
    contract_revision: revision,
    period: z
      .strictObject({
        starts_on: date,
        ends_on: date,
      })
      .refine((value) => value.starts_on <= value.ends_on, "period ends before it starts"),
  }),
])

const contact = z.strictObject({
  id: z.uuid().lowercase(),
  revision: revision,
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("issued"),
    copy: z
      .strictObject({
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        byte_size: z.number().int().positive(),
      })
      .optional(),
    application_number: applicationNumber,
  }),
  z.strictObject({
    type: z.literal("voided"),
    application_number: applicationNumber,
  }),
  z.strictObject({ type: z.literal("discarded") }),
])

export const invoiceInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: expectedRevision,
    kind: z.enum(["invoice", "return"]),
    /** 会社が請求書に付ける番号。付けないなら省く。 */
    number: text.optional(),
    /** 一枚の請求書に対応する予定の版と回。承認の本文に含める。 */
    billing_plan: z
      .strictObject({
        id: z.uuid().lowercase(),
        revision: z.number().int().min(1).max(2147483646),
        line: z.number().int().positive(),
      })
      .optional(),
    original: z.strictObject({ invoice_id: z.uuid().lowercase() }).nullable(),
    basis: basis.nullable(),
    counterparty: z.strictObject({ id: z.uuid().lowercase(), revision, name: text }),
    /** 以前の版は持たないため、省いたときは連絡先を指さない。 */
    contact: contact.nullable().default(null),
    issued_on: date,
    due_on: date.nullable(),
    price_basis: z.enum(["exclusive", "inclusive"]),
    lines: z.array(line).min(1),
    note: note.nullable(),
    status: z.enum(["draft", "issued", "voided", "discarded"]),
    change,
    reason: note,
  })
  .refine(InvoiceChangeValue.isConsistent, "inconsistent invoice")
