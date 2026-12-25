import { z } from "zod"
import { ShiftTimelineValue } from "@open-base/core/attendance/shift/domain/values/shift-timeline.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action:
    | "void"
    | "correct"
    | "close"
    | "withdraw"
    | "clock_in"
    | "break_start"
    | "break_end"
    | "clock_out"
    | "apply"
  application_number?: number | undefined
  correction?:
    | Readonly<{ starts_at: string; ends_at: string; breaks: { start: string; end: string }[] }>
    | undefined
}>

/** 利用者が送る勤務の一つの版。打刻、訂正と締めと無効の申請、その承認の反映と取り下げを `action` で区別する。 */
export class ShiftChangeValue {
  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      /** 承認する人が一覧で読む文なので、500字まで。 */
      reason: z.string().trim().min(1).max(500),
      application_number: z.number().int().positive().optional(),
      action: z.enum([
        "clock_in",
        "break_start",
        "break_end",
        "clock_out",
        "correct",
        "close",
        "void",
        "withdraw",
        "apply",
      ]),
      correction: z
        .strictObject({
          starts_at: z.string(),
          ends_at: z.string(),
          breaks: z.array(z.strictObject({ start: z.string(), end: z.string() })),
        })
        .optional(),
    })
    .refine(
      (c) =>
        (c.action === "correct") === (c.correction !== undefined) &&
        (c.action === "apply") === (c.application_number !== undefined),
    )

  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  readonly application_number?
  readonly correction?: ShiftTimelineValue

  constructor(props: Props) {
    const change = ShiftChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.reason = change.reason
    this.action = change.action
    this.application_number = change.application_number

    if (change.correction) {
      this.correction = new ShiftTimelineValue(change.correction)
    }

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }
}
