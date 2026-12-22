import { z } from "zod"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"

const basis = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("order"), order_id: z.uuid() }),
  z.strictObject({
    type: z.literal("contract"),
    contract_id: z.uuid(),
    contract_revision: invoiceFieldRules.revisionSchema,
    period: z
      .strictObject({
        starts_on: invoiceFieldRules.dateSchema,
        ends_on: invoiceFieldRules.dateSchema,
      })
      .refine((value) => value.starts_on <= value.ends_on, "period ends before it starts"),
  }),
])

const contact = z.strictObject({
  id: z.uuid().lowercase(),
  revision: invoiceFieldRules.revisionSchema,
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("issued"),
    application_number: invoiceFieldRules.applicationNumberSchema,
  }),
  z.strictObject({
    type: z.literal("voided"),
    application_number: invoiceFieldRules.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("discarded") }),
])

export const invoiceInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: invoiceFieldRules.expectedRevisionSchema,
    kind: z.enum(["invoice", "return"]),
    original: z.strictObject({ invoice_id: z.uuid() }).nullable(),
    basis: basis.nullable(),
    counterparty: invoiceFieldRules.counterpartySchema,
    /** 以前の版は持たないため、省いたときは連絡先を指さない。 */
    contact: contact.nullable().default(null),
    issued_on: invoiceFieldRules.dateSchema,
    due_on: invoiceFieldRules.dateSchema.nullable(),
    price_basis: z.enum(["exclusive", "inclusive"]),
    lines: z.array(InvoiceChangeValue.lineSchema).min(1).max(1000),
    note: invoiceFieldRules.noteSchema.nullable(),
    status: z.enum(["draft", "issued", "voided", "discarded"]),
    change,
    reason: invoiceFieldRules.noteSchema,
  })
  .refine(InvoiceChangeValue.isConsistent, "inconsistent invoice")
