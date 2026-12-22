import { z } from "zod"
import { taxLineRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-line-rules"
import { taxRatioRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-ratio-rules"
import { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

const text = z.string().trim().min(1).max(200)

const note = z.string().trim().min(1).max(1000)

const subject = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("self") }),
  z.strictObject({
    type: z.literal("counterparty"),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
  }),
])

const confirmation = z.strictObject({
  checked_on: taxLineRules.taxDateSchema,
  source: z.enum(["public_registry", "invoice", "declaration"]),
  note: note.nullable(),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("voided") }),
])

export const taxProfileInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    subject,
    taxable: z.enum(["taxable", "exempt", "unknown"]),
    registrations: z.array(TaxProfileChangeValue.registrationSchema).max(20),
    confirmation: confirmation.nullable(),
    invoice_rounding: z.enum(taxRatioRules.TAX_ROUNDINGS).nullable(),
    status: z.enum(["active", "voided"]),
    change,
    reason: note,
  })
  .refine(TaxProfileChangeValue.isConsistent, "inconsistent tax profile")
