import { z } from "zod"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const expectedRevision = z.number().int().min(0).max(2147483646)

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("recorded") }),
  z.strictObject({ type: z.literal("reallocated") }),
  z.strictObject({ type: z.literal("voided") }),
  z.strictObject({ type: z.literal("refunded") }),
  z.strictObject({ type: z.literal("refund_voided"), refund_id: z.uuid().lowercase() }),
])

export const invoicePaymentInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: expectedRevision,
    counterparty: z.strictObject({
      id: z.uuid().lowercase(),
      revision: z.number().int().min(1).max(2147483647),
      name: text,
    }),
    received_on: date,
    amount_minor: positiveMinor,
    method: z.enum(["bank_transfer", "cash", "other"]),
    reference: text.nullable(),
    allocations: z.array(
      z.strictObject({ invoice_id: z.uuid().lowercase(), amount_minor: positiveMinor }),
    ),
    refunds: z
      .array(
        z.strictObject({
          id: z.uuid().lowercase(),
          refunded_on: date,
          amount_minor: positiveMinor,
          method: z.enum(["bank_transfer", "cash", "other"]),
          reference: text.nullable(),
          status: z.enum(["active", "voided"]),
        }),
      )
      .optional(),
    approval: z
      .strictObject({
        type: z.literal("approved"),
        application_number: z.number().int().positive(),
      })
      .optional(),
    status: z.enum(["active", "voided"]),
    change,
    reason: note,
  })
  .refine(PaymentChangeValue.isConsistent, "inconsistent invoice payment")
