import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"
import { JournalPeriodRangeValue } from "@open-base/core/accounting/journal/domain/values/journal-period-range.value"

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

/**
 * 月か年度の締めの一つの版。`status` は仕訳を計上できるか、`pending` は承認を待つ申請。締めと
 * 締めの解除は、申請の版を承認に回し、承認を受けた後に再認証して確定の版を足す。
 */
export class PeriodChangeValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly period = z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("month"),
      month: z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/),
    }),
    z.strictObject({
      type: z.literal("year"),
      starts_on: PeriodChangeValue.date,
      ends_on: PeriodChangeValue.date,
    }),
  ])

  private static readonly change = z.discriminatedUnion("type", [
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

  /** 版の変更ごとに決まる、確定した状態と承認を待つ申請。 */
  private static readonly STATE_OF = {
    close_requested: { status: "open", pending: "close" },
    closed: { status: "closed", pending: null },
    reopen_requested: { status: "closed", pending: "reopen" },
    reopened: { status: "open", pending: null },
  } as const

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      period: PeriodChangeValue.period,
      status: z.enum(["open", "closed"]),
      pending: z.enum(["close", "reopen"]).nullable(),
      change: PeriodChangeValue.change,
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((value) => PeriodChangeValue.isConsistent(value), "inconsistent journal period")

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

  static isConsistent(this: void, value: Props) {
    const state =
      value.change.type === "withdrawn" ? null : PeriodChangeValue.STATE_OF[value.change.type]

    return (
      JournalPeriodRangeValue.of(value.period) !== null &&
      (state === null
        ? value.pending === null
        : state.status === value.status && state.pending === value.pending)
    )
  }

  /** 締めか解除を申請する版か。 */
  get isRequest() {
    return this.change.type === "close_requested" || this.change.type === "reopen_requested"
  }

  /** 期間の識別と日付の範囲。 */
  get range() {
    const range = JournalPeriodRangeValue.of(this.period)

    if (!range) {
      throw new Error("inconsistent journal period")
    }

    return range
  }

  /** 同じ期間の版か。 */
  hasSamePeriod(other: PeriodChangeValue) {
    return sameJson(this.period, other.period)
  }
}
