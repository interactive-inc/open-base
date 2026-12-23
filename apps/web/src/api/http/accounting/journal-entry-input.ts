import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("posted"),
    application_number: journalFieldRules.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("discarded") }),
])

export const journalEntryInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    entry_date: journalFieldRules.dateSchema,
    description: journalFieldRules.textSchema,
    counterparty: z
      .strictObject({
        id: z.uuid().lowercase(),
        revision: z.number().int().min(1).max(2147483647),
        name: journalFieldRules.textSchema,
      })
      .nullable(),
    lines: z.array(EntryChangeValue.lineSchema).min(2).max(1000),
    tax: z
      .strictObject({
        price_basis: z.enum(["exclusive", "inclusive"]),
        rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
      })
      .nullable(),
    source: EntryChangeValue.sourceSchema.nullable(),
    corrects: z
      .strictObject({ entry_id: z.uuid(), kind: z.enum(["reversal", "replacement"]) })
      .nullable(),
    evidence: z.array(EntryChangeValue.evidenceSchema).max(50),
    status: z.enum(["draft", "posted", "discarded"]),
    change,
    reason: journalFieldRules.noteSchema,
  })
  .refine(EntryChangeValue.isBalanced, "journal_entry_unbalanced")
  .refine(EntryChangeValue.isConsistent, "inconsistent journal entry")
