import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action: "cancel" | "apply" | "plan" | "overtime"
  starts_at: string
  ends_at: string
  application_number?: number | undefined
}>

/** 利用者が送る勤務予定の一つの版。予定、時間外の申請、承認の反映、取消を `action` で区別する。 */
export class ScheduleChangeValue {
  private static readonly instant = z.iso
    .datetime({ precision: 3 })
    .refine((value) => new Date(value).toISOString() === value)

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      reason: z.string().trim().min(1).max(500),
      application_number: z.number().int().positive().optional(),
      action: z.enum(["plan", "overtime", "cancel", "apply"]),
      starts_at: ScheduleChangeValue.instant,
      ends_at: ScheduleChangeValue.instant,
    })
    .refine(
      (c) =>
        c.ends_at > c.starts_at && (c.action === "apply") === (c.application_number !== undefined),
    )

  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  readonly starts_at
  readonly ends_at
  readonly application_number?

  constructor(props: Props) {
    const change = ScheduleChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.reason = change.reason
    this.action = change.action
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.application_number = change.application_number
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  hasSamePeriod(other: ScheduleChangeValue) {
    return this.starts_at === other.starts_at && this.ends_at === other.ends_at
  }
}
