import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  retirement?: Readonly<{
    employment_id: string
    terminated_employment_id: string
    verified_on: string
  }>
  reason: string
  action: "correct" | "cancel" | "notify" | "reschedule" | "take"
  starts_at: string
  ends_at: string
  category: "other" | "annual" | "special"
  reference?: string | undefined
  deduction?: Readonly<{
    grant_id: string
    grant_revision: number
    unit: "day" | "hour"
    amount: number
  }>
}>

/** 利用者が送る休暇の一つの版。届出、日程変更、取得、訂正、取消を `action` で区別する。 */
export class LeaveChangeValue {
  /** 日時。会社の時間帯の日付にしても、年が4桁に収まる範囲に限る。 */
  private static readonly instant = z.iso
    .datetime({ precision: 3 })
    .refine((value) => value >= "1900-01-01" && value < "9999-12-31", "date out of range")

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().nonnegative().max(2147483646),
      retirement: z
        .strictObject({
          employment_id: z.string().regex(/^\S{1,128}$/),
          terminated_employment_id: z.string().regex(/^\S{1,128}$/),
          verified_on: z.iso.date(),
        })
        .optional(),
      reason: z.string().trim().min(1).max(500),
      action: z.enum(["notify", "reschedule", "take", "cancel", "correct"]),
      starts_at: LeaveChangeValue.instant,
      ends_at: LeaveChangeValue.instant,
      category: z.enum(["annual", "special", "other"]),
      reference: z.string().trim().min(1).max(200).optional(),
      deduction: z
        .strictObject({
          grant_id: z.uuid().lowercase(),
          grant_revision: z.number().int().positive(),
          unit: z.enum(["day", "hour"]),
          amount: z.number().multipleOf(0.5).positive().max(100000),
        })
        .optional(),
    })
    .refine(
      (c) =>
        c.ends_at > c.starts_at &&
        (["take", "correct"].includes(c.action) ? !!c.reference : c.deduction === undefined),
    )

  readonly id
  readonly expected_revision
  readonly retirement?
  readonly reason
  readonly action
  readonly starts_at
  readonly ends_at
  readonly category
  readonly reference?
  readonly deduction?

  constructor(props: Props) {
    const change = LeaveChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.retirement = change.retirement
    this.reason = change.reason
    this.action = change.action
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.category = change.category
    this.reference = change.reference
    this.deduction = change.deduction
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  hasSamePeriod(other: LeaveChangeValue) {
    return this.starts_at === other.starts_at && this.ends_at === other.ends_at
  }
}
