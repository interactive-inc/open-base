import { contractFields } from "@open-base/core/commerce/contract/lib/contract-fields"
import { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"
import { z } from "zod"

export const contractInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: contractFields.text,
    reference: z.string().trim().min(1).max(100).nullable(),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: contractFields.text,
    counterparty_role: z.enum(["customer", "supplier", "partner"]),
    kind: z.enum([
      "sale",
      "contracting",
      "quasi_mandate",
      "dispatch",
      "license",
      "lease",
      "nondisclosure",
      "master",
      "other",
    ]),
    consumer: z.boolean(),
    formation: z.enum(["electronic", "paper"]),
    concluded_on: contractFields.date,
    starts_on: contractFields.date,
    ends_on: contractFields.date.nullable(),
    renewal: contractFields.renewal,
    termination_notice_days: contractFields.days.nullable(),
    pricing: contractFields.pricing,
    pricing_note: contractFields.note.nullable(),
    obligations: z.array(contractFields.obligation).max(50),
    terms: z.string().trim().min(1).max(4000),
    documents: z.array(contractFields.documentSchema).max(50),
    status: z.enum(["active", "terminated", "voided"]),
    termination: contractFields.termination.nullable(),
    change: contractFields.change,
    reason: contractFields.note,
  })
  .refine(ContractChangeValue.isConsistent, "inconsistent contract")
