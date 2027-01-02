import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

const id = z.uuid().lowercase()
const instant = z.iso.datetime({ offset: true })
const text = z.string().trim().min(1).max(1000)
const common = {
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  driver_employee_id: z.string().regex(/^\S{1,128}$/),
  recorded_on: z.iso.date(),
  status: z.enum(["recorded", "voided"]),
  reason: text.nullable(),
}

const versionSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("plan"),
    vehicle_id: id,
    relief_driver_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    started_at: instant,
    ended_at: instant,
    route: text,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("roll_call"),
    vehicle_id: id,
    conducted_at: instant,
    plan: z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) }).nullable(),
    decision: z.enum(["proceed", "hold", "cancel"]),
    instruction: text,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("training"),
    instructor_employee_id: z.string().regex(/^\S{1,128}$/),
    started_at: instant,
    ended_at: instant,
    topic: text,
  }),
])

type Props = Readonly<{ version: z.infer<typeof versionSchema> }>

/** 運行計画・点呼・安全教育の一件。判定や指示は管理者が決めた内容だけを残す。 */
export class DrivingActivityEntity {
  readonly version

  constructor(props: Props) {
    this.version = Object.freeze(versionSchema.parse(props.version))
    Object.freeze(this)
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  validate(previous: DrivingActivityEntity | null, today: string, now: Date) {
    if ((previous?.revision ?? 0) !== this.version.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    if (!previous && (this.version.status !== "recorded" || this.version.reason !== null)) {
      return new ConflictError("driving_activity_first_revision_invalid")
    }

    if (previous && (previous.version.status === "voided" || this.version.reason === null)) {
      return new ConflictError("driving_activity_change_invalid")
    }

    if (
      previous &&
      (previous.version.kind !== this.version.kind ||
        previous.version.driver_employee_id !== this.version.driver_employee_id ||
        (previous.version.kind !== "training" &&
          this.version.kind !== "training" &&
          previous.version.vehicle_id !== this.version.vehicle_id))
    ) {
      return new ConflictError("driving_activity_subject_fixed")
    }

    if (this.version.recorded_on !== today) {
      return new ConflictError("driving_activity_date_invalid")
    }

    if (
      this.version.kind !== "roll_call" &&
      !(Date.parse(this.version.started_at) < Date.parse(this.version.ended_at))
    ) {
      return new ConflictError("driving_activity_period_invalid")
    }

    if (this.version.kind === "plan") {
      if (this.version.relief_driver_employee_id === this.version.driver_employee_id) {
        return new ConflictError("driving_activity_relief_driver_invalid")
      }
    } else if (
      Date.parse(
        this.version.kind === "roll_call" ? this.version.conducted_at : this.version.ended_at,
      ) > now.getTime()
    ) {
      return new ConflictError("driving_activity_in_future")
    }

    return null
  }

  /** 既に記録した点呼は、計画が改まった後でも当時の版を保って訂正・取消できる。 */
  newPlan(previous: DrivingActivityEntity | null) {
    if (this.version.kind !== "roll_call" || !this.version.plan) {
      return null
    }

    if (
      previous?.version.kind === "roll_call" &&
      previous.version.plan?.id === this.version.plan.id &&
      previous.version.plan.revision === this.version.plan.revision
    ) {
      return null
    }

    return this.version.plan
  }

  /** 点呼で運行計画を指すときは、同じ車両で運転者か交代運転者として配置した人に限る。 */
  matchesPlan(plan: DrivingActivityEntity | null) {
    if (this.version.kind !== "roll_call" || !this.version.plan) {
      return true
    }

    return (
      plan?.version.kind === "plan" &&
      plan.version.status === "recorded" &&
      plan.version.id === this.version.plan.id &&
      plan.revision === this.version.plan.revision &&
      plan.version.vehicle_id === this.version.vehicle_id &&
      (plan.version.driver_employee_id === this.version.driver_employee_id ||
        plan.version.relief_driver_employee_id === this.version.driver_employee_id)
    )
  }
}
