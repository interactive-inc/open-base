import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsVehicleRegistered } from "@open-base/core/asset/vehicle/interface/queries/is-vehicle-registered"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"

type Deps = Readonly<{
  logsRepository: DrivingLogRepository
  isVehicleRegistered: IsVehicleRegistered
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  driver_employee_id: string
  vehicle_id: string
  started_at: string
  ended_at: string
  distance_km: number | null
  note: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
  key: string
  /** 運転者がCompanyの名簿にいるか。在籍を求めるかは入口が決め、読んで渡す。 */
  isEmployeeRegistered: boolean
  today: string
  now: Date
}>

/**
 * 運転の日誌の一件の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者が名簿に、車両が
 * 台帳にあることを確かめる。
 */
export class RecordDrivingLog {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "isEmployeeRegistered", "today", "now"])
    const loaded = await this.deps.logsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state

    if (replay) {
      return sameJson(replay.snapshot, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const log = DrivingLogEntity.change(state?.log ?? null, change, {
      today: props.today,
      now: props.now,
    })

    if (log instanceof ApplicationError) {
      return log
    }

    if (!props.isEmployeeRegistered) {
      return new NotFoundError("employee_not_found")
    }

    if (!(await this.deps.isVehicleRegistered.execute({ id: props.vehicle_id }))) {
      return new NotFoundError("vehicle_not_found")
    }

    return this.deps.logsRepository.save(log, props.key)
  }
}
