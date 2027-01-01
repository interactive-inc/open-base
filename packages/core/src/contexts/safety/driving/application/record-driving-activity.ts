import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { DrivingActivityRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-activity.repository"
import { DrivingActivityEntity } from "@open-base/core/safety/driving/domain/entities/driving-activity.entity"

type Deps = Readonly<{ activitiesRepository: DrivingActivityRepository }>

type Props = Readonly<
  {
    id: string
    expected_revision: number
    driver_employee_id: string
    recorded_on: string
    status: "recorded" | "voided"
    reason: string | null
    key: string
    employeeId: string
    today: string
    now: Date
    areEmployeesRegistered: boolean
    isVehicleRegistered: boolean
  } & (
    | {
        kind: "plan"
        vehicle_id: string
        relief_driver_employee_id: string | null
        started_at: string
        ended_at: string
        route: string
      }
    | {
        kind: "roll_call"
        vehicle_id: string
        conducted_at: string
        plan: { id: string; revision: number } | null
        decision: "proceed" | "hold" | "cancel"
        instruction: string
      }
    | {
        kind: "training"
        instructor_employee_id: string
        started_at: string
        ended_at: string
        topic: string
      }
  )
>

/** 運行計画と交代者、点呼、交通安全教育を版で残す。点呼は保存の時も最新の計画と結ぶ。 */
export class RecordDrivingActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const activity = new DrivingActivityEntity({
      version: omitKeys(props, [
        "key",
        "employeeId",
        "today",
        "now",
        "areEmployeesRegistered",
        "isVehicleRegistered",
      ]),
    })

    const loaded = await this.deps.activitiesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, activity.version)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const invalid = activity.validate(loaded.current, props.today, props.now)

    if (invalid) {
      return invalid
    }

    if (!props.areEmployeesRegistered) {
      return new NotFoundError("employee_not_found")
    }

    if (!props.isVehicleRegistered) {
      return new NotFoundError("vehicle_not_found")
    }

    const plan = activity.newPlan(loaded.current)

    if (plan && !activity.matchesPlan(await this.deps.activitiesRepository.latest(plan.id))) {
      return new ConflictError("driving_activity_plan_invalid")
    }

    return this.deps.activitiesRepository.save(
      activity,
      props.key,
      props.employeeId,
      props.today,
      plan,
    )
  }
}
