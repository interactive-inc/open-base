import { z } from "zod"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const period = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("month"),
    month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
  }),
  z.strictObject({
    type: z.literal("year"),
    starts_on: date,
    ends_on: date,
  }),
])

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("close_requested") }),
  z.strictObject({
    type: z.literal("closed"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("reopen_requested") }),
  z.strictObject({
    type: z.literal("reopened"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])

export const journalPeriodInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    period,
    status: z.enum(["open", "closed"]),
    pending: z.enum(["close", "reopen"]).nullable(),
    change,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(PeriodChangeValue.isConsistent, "inconsistent journal period")
