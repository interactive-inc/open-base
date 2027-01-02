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
  annual_basis?: Readonly<{
    kind: "statutory" | "additional"
    base_date: string
    hourly?: Readonly<{ hours_per_day: number; allocated_hours: number; agreement: string }>
  }>
  policy_version: string
  reference: string
  time_zone: string
}>

type Usage = Readonly<{
  unit: "day" | "hour"
  starts_at: string
  ends_at: string
  amount: number
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    employee_id: z.string().regex(/^\S{1,128}$/),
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
    annual_basis: z
      .strictObject({
        kind: z.enum(["statutory", "additional"]),
        base_date: z.iso.date(),
        hourly: z
          .strictObject({
            hours_per_day: z.number().int().positive().max(24),
            allocated_hours: z.number().int().positive().max(120),
            agreement: z.string().trim().min(1).max(200),
          })
          .optional(),
      })
      .optional(),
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
  readonly annual_basis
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
    this.annual_basis = grant.annual_basis
    this.policy_version = grant.policy_version
    this.reference = grant.reference
    this.time_zone = grant.time_zone
    Object.freeze(this)
  }

  static isConsistent(this: void, grant: Omit<Props, "time_zone">) {
    const hourly = grant.annual_basis?.hourly

    return (
      (grant.annual_basis?.kind !== "statutory" || grant.unit === "day") &&
      (!hourly ||
        (grant.annual_basis?.kind === "statutory" &&
          hourly.allocated_hours <= hourly.hours_per_day * Math.min(grant.amount, 5))) &&
      (!grant.annual_basis || grant.category === "annual") &&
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
      (!previous.annual_basis?.hourly ||
        this.amount === 0 ||
        previous.annual_basis.hourly.hours_per_day === this.annual_basis?.hourly?.hours_per_day) &&
      (!previous.annual_basis || previous.annual_basis.kind === this.annual_basis?.kind) &&
      previous.time_zone === this.time_zone
    )
  }

  accepts(leave: LeaveEntity) {
    return (
      this.employee_id === leave.employeeId &&
      this.category === leave.version.category &&
      leave.status === "taken" &&
      this.id === leave.version.deduction?.grant_id &&
      leave.quantityFits &&
      this.revision === leave.version.deduction.grant_revision
    )
  }

  /** 消化は開始日の残高に反映する。一つの取得が繰越の境をまたぐときは、期間ごとに分けて記録する。 */
  balance(on: string, uses: ReadonlyArray<Usage>) {
    // 換算時は先に時間数で足し引きし、端数日の丸めで残高を増減させない。
    const hourly = this.annual_basis?.hourly
    const scale = hourly?.hours_per_day ?? 1
    let consumedHours = 0
    let regular = 0
    let carried = 0
    let used = 0

    for (const use of uses) {
      const start = calendarDate(use.starts_at, this.time_zone)
      const end = calendarDate(new Date(Date.parse(use.ends_at) - 1).toISOString(), this.time_zone)

      let amount = use.amount * scale

      if (use.unit !== this.unit) {
        if (!hourly || use.unit !== "hour" || !Number.isInteger(use.amount)) {
          return null
        }

        amount = use.amount
        consumedHours += amount

        if (consumedHours > hourly.allocated_hours) {
          return null
        }
      }

      if (start < this.granted_on || end > (this.carryover?.expires_on ?? this.expires_on)) {
        return null
      }

      if (start <= this.expires_on) {
        if (end > this.expires_on) {
          return null
        }

        regular += amount
      } else {
        carried += amount
      }

      if (start <= on) {
        used += amount
      }
    }

    const remaining = this.amount * scale - regular
    const carry = Math.min(remaining, (this.carryover?.limit ?? 0) * scale)

    if (remaining < 0 || carried > carry) {
      return null
    }

    const granted = on >= this.granted_on ? this.amount * scale : 0
    const carriedOver = on > this.expires_on ? carry : 0

    const expired =
      on <= this.expires_on
        ? 0
        : this.carryover && on <= this.carryover.expires_on
          ? remaining - carry
          : remaining - carried

    return {
      on,
      granted: granted / scale,
      used: used / scale,
      carried_over: carriedOver / scale,
      expired: expired / scale,
      available: (granted - used - expired) / scale,
    }
  }
}
