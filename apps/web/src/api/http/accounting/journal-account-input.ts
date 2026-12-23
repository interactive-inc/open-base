import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"

const subAccount = z
  .strictObject({
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
  })
  .refine(journalFieldRules.isValidPeriod, "sub account expires before it starts")

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("voided") }),
])

export const journalAccountInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    category: z.enum(AccountChangeValue.JOURNAL_ACCOUNT_CATEGORIES),
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
    sub_accounts: z.array(subAccount).max(500),
    status: z.enum(["active", "voided"]),
    change,
    reason: journalFieldRules.noteSchema,
  })
  .refine(AccountChangeValue.isConsistent, "inconsistent journal account")
