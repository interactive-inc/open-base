import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { journalPeriodRules } from "@open-base/core/accounting/journal/lib/journal-period-rules"

type JournalPeriodFields = z.infer<typeof PeriodChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  period: { type: "month"; month: string } | { type: "year"; starts_on: string; ends_on: string }
  status: "closed" | "open"
  pending: "close" | "reopen" | null
  change:
    | { type: "close_requested" }
    | { type: "closed"; application_number: number }
    | { type: "reopen_requested" }
    | { type: "reopened"; application_number: number }
    | { type: "withdrawn" }
  reason: string
}>

export class PeriodChangeValue {
  readonly id
  readonly expected_revision
  readonly period
  readonly status
  readonly pending
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = PeriodChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.period = fields.period
    this.status = fields.status
    this.pending = fields.pending
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  private static readonly period = z.discriminatedUnion("type", [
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

  private static readonly change = z.discriminatedUnion("type", [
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

  /**
   * 月か年度の締めの一つの版。`status` は仕訳を計上できるか、`pending` は承認を待つ申請。締めと
   * 締めの解除は、申請の版を承認に回し、承認を受けた後に再認証して確定の版を足す。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    period: PeriodChangeValue.period,
    status: z.enum(["open", "closed"]),
    pending: z.enum(["close", "reopen"]).nullable(),
    change: PeriodChangeValue.change,
    reason: journalFieldRules.noteSchema,
  })

  /** 版の変更ごとに決まる、確定した状態と承認を待つ申請。 */
  private static readonly STATE_OF = {
    close_requested: { status: "open", pending: "close" },
    closed: { status: "closed", pending: null },
    reopen_requested: { status: "closed", pending: "reopen" },
    reopened: { status: "open", pending: null },
  } as const

  static isConsistent(this: void, value: JournalPeriodFields) {
    const state =
      value.change.type === "withdrawn" ? null : PeriodChangeValue.STATE_OF[value.change.type]

    return (
      journalPeriodRules.range(value.period) !== null &&
      (state === null
        ? value.pending === null
        : state.status === value.status && state.pending === value.pending)
    )
  }

  static readonly schema = PeriodChangeValue.fieldsSchema.refine(
    PeriodChangeValue.isConsistent,
    "inconsistent journal period",
  )
}
