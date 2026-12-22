import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"

const period = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("month"),
    month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
  }),
  z.strictObject({
    type: z.literal("year"),
    starts_on: journalFieldRules.dateSchema,
    ends_on: journalFieldRules.dateSchema,
  }),
])

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("close_requested") }),
  z.strictObject({
    type: z.literal("closed"),
    application_number: journalFieldRules.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("reopen_requested") }),
  z.strictObject({
    type: z.literal("reopened"),
    application_number: journalFieldRules.applicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])

export const journalPeriodInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    period,
    status: z.enum(["open", "closed"]),
    pending: z.enum(["close", "reopen"]).nullable(),
    change,
    reason: journalFieldRules.noteSchema,
  })
  .refine(PeriodChangeValue.isConsistent, "inconsistent journal period")
