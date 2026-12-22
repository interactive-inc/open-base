import { z } from "zod"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("recorded") }),
  z.strictObject({ type: z.literal("reallocated") }),
  z.strictObject({ type: z.literal("voided") }),
])

export const invoicePaymentInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: invoiceFieldRules.expectedRevisionSchema,
    counterparty: invoiceFieldRules.counterpartySchema,
    received_on: invoiceFieldRules.dateSchema,
    amount_minor: invoiceFieldRules.positiveMinorSchema,
    method: z.enum(["bank_transfer", "cash", "other"]),
    reference: invoiceFieldRules.textSchema.nullable(),
    allocations: z.array(PaymentChangeValue.allocationSchema).max(100),
    status: z.enum(["active", "voided"]),
    change,
    reason: invoiceFieldRules.noteSchema,
  })
  .refine(PaymentChangeValue.isConsistent, "inconsistent invoice payment")
