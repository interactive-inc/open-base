import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/utils"
import type { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  category: "annual" | "special" | "other"
  unit: "day" | "hour"
  amount: number
  granted_on: string
  expires_on: string
  carryover: Readonly<{ limit: number; expires_on: string }> | null
  policy_version: string
  reference: string
  time_zone: string
}>

type Usage = Readonly<{
  starts_at: string
  ends_at: string
  amount: number
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    employee_id: z.uuid().lowercase(),
    category: z.enum(["annual", "special", "other"]),
    unit: z.enum(["day", "hour"]),
    amount: z.number().multipleOf(0.5).min(0).max(100000),
    granted_on: z.iso.date(),
    expires_on: z.iso.date(),
    carryover: z
      .strictObject({
        limit: z.number().multipleOf(0.5).positive().max(100000),
        expires_on: z.iso.date(),
      })
      .nullable(),
    policy_version: z.string().trim().min(1).max(100),
    reference: z.string().trim().min(1).max(200),
    time_zone: z.string().min(1),
  })
  .refine((grant) => LeaveGrantEntity.isConsistent(grant))

/** 一つの付与。付与時の時間帯で期限を区切り、繰越の上限を超えた分と最終期限を過ぎた分が失効する。 */
export class LeaveGrantEntity {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly category
  readonly unit
  readonly amount
  readonly granted_on
  readonly expires_on
  readonly carryover
  readonly policy_version
  readonly reference
  readonly time_zone

  constructor(props: Props) {
    const grant = schema.parse(props)

    this.id = grant.id
    this.expected_revision = grant.expected_revision
    this.employee_id = grant.employee_id
    this.category = grant.category
    this.unit = grant.unit
    this.amount = grant.amount
    this.granted_on = grant.granted_on
    this.expires_on = grant.expires_on
    this.carryover = grant.carryover
    this.policy_version = grant.policy_version
    this.reference = grant.reference
    this.time_zone = grant.time_zone
    Object.freeze(this)
  }

  static isConsistent(this: void, grant: Omit<Props, "time_zone">) {
    return (
      grant.granted_on <= grant.expires_on &&
      (grant.amount > 0 || grant.expected_revision > 0) &&
      (grant.carryover === null ||
        (grant.carryover.limit <= grant.amount && grant.expires_on < grant.carryover.expires_on))
    )
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 従業員や単位が違えば別の付与。訂正では変えない。 */
  follows(previous: LeaveGrantEntity | null) {
    if (!previous) {
      return this.expected_revision === 0
    }

    return (
      previous.id === this.id &&
      previous.revision === this.expected_revision &&
      previous.employee_id === this.employee_id &&
      previous.category === this.category &&
      previous.unit === this.unit &&
      previous.time_zone === this.time_zone
    )
  }

  accepts(leave: LeaveEntity) {
    return (
      this.employee_id === leave.employeeId &&
      this.category === leave.version.category &&
      leave.status === "taken" &&
      this.id === leave.version.deduction?.grant_id &&
      this.unit === leave.version.deduction.unit &&
      this.revision === leave.version.deduction.grant_revision
    )
  }

  /** 消化は開始日の残高に反映する。一つの取得が繰越の境をまたぐときは、期間ごとに分けて記録する。 */
  balance(on: string, uses: ReadonlyArray<Usage>) {
    let regular = 0
    let carried = 0
    let used = 0

    for (const use of uses) {
      const start = calendarDate(use.starts_at, this.time_zone)
      const end = calendarDate(new Date(Date.parse(use.ends_at) - 1).toISOString(), this.time_zone)

      if (start < this.granted_on || end > (this.carryover?.expires_on ?? this.expires_on)) {
        return null
      }

      if (start <= this.expires_on) {
        if (end > this.expires_on) {
          return null
        }

        regular += use.amount
      } else {
        carried += use.amount
      }

      if (start <= on) {
        used += use.amount
      }
    }

    const remaining = this.amount - regular
    const carry = Math.min(remaining, this.carryover?.limit ?? 0)

    if (remaining < 0 || carried > carry) {
      return null
    }

    const granted = on >= this.granted_on ? this.amount : 0
    const carriedOver = on > this.expires_on ? carry : 0

    const expired =
      on <= this.expires_on
        ? 0
        : this.carryover && on <= this.carryover.expires_on
          ? remaining - carry
          : remaining - carried

    return {
      on,
      granted,
      used,
      carried_over: carriedOver,
      expired,
      available: granted - used - expired,
    }
  }
}
