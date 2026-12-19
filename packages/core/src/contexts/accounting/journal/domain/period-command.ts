import { z } from "zod"
import {
  journalApplicationNumberSchema,
  journalDateSchema,
  journalExpectedRevisionSchema,
  journalNoteSchema,
} from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"
import { journalPeriodRange } from "@open-base/core/accounting/journal/domain/values/journal-period.value"

const period = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("month"),
    month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
  }),
  z.strictObject({
    type: z.literal("year"),
    starts_on: journalDateSchema,
    ends_on: journalDateSchema,
  }),
])

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("close_requested") }),
  z.strictObject({ type: z.literal("closed"), application_number: journalApplicationNumberSchema }),
  z.strictObject({ type: z.literal("reopen_requested") }),
  z.strictObject({
    type: z.literal("reopened"),
    application_number: journalApplicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])

/**
 * 月か年度の締めの一つの版。`status` は仕訳を計上できるか、`pending` は承認を待つ申請。締めと
 * 締めの解除は、申請の版を承認に回し、承認を受けた後に再認証して確定の版を足す。
 */
export const journalPeriodFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: journalExpectedRevisionSchema,
  period,
  status: z.enum(["open", "closed"]),
  pending: z.enum(["close", "reopen"]).nullable(),
  change,
  reason: journalNoteSchema,
})
type JournalPeriodFields = z.infer<typeof journalPeriodFieldsSchema>

/** 版の変更ごとに決まる、確定した状態と承認を待つ申請。 */
const STATE_OF = {
  close_requested: { status: "open", pending: "close" },
  closed: { status: "closed", pending: null },
  reopen_requested: { status: "closed", pending: "reopen" },
  reopened: { status: "open", pending: null },
} as const

export function isConsistentJournalPeriod(value: JournalPeriodFields) {
  const state = value.change.type === "withdrawn" ? null : STATE_OF[value.change.type]
  return (
    journalPeriodRange(value.period) !== null &&
    (state === null
      ? value.pending === null
      : state.status === value.status && state.pending === value.pending)
  )
}

export const journalPeriodCommandSchema = journalPeriodFieldsSchema.refine(
  isConsistentJournalPeriod,
  "inconsistent journal period",
)
export type JournalPeriodCommand = z.infer<typeof journalPeriodCommandSchema>
