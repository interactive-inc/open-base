import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"

type Deps = Readonly<{
  logsRepository: DrivingLogRepository

  /** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */

  today: string
  now: Date
  /**
   * 従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。在籍を求めるかは合成側が
   * 決める。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly WriteEffect[] | NotFoundError>
  /**
   * 車両が社用車の台帳にあることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。社用車の
   * `interface/queries/require-registered-vehicle` を使う。
   */
  checkVehicle: (vehicleId: string) => Promise<readonly WriteEffect[] | NotFoundError>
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
}>

/**
 * 運転の日誌の一件の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者と車両を保存と同じ
 * バッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。
 */
export class RecordDrivingLog {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.logsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const log = DrivingLogEntity.change(state?.log ?? null, omitKeys(props, ["key"]), {
      today: this.deps.today,
      now: this.deps.now,
    })

    if (log instanceof ApplicationError) {
      return log
    }

    const employees = await this.deps.checkEmployees([props.driver_employee_id])

    if (employees instanceof ApplicationError) {
      return employees
    }

    const vehicle = await this.deps.checkVehicle(props.vehicle_id)

    if (vehicle instanceof ApplicationError) {
      return vehicle
    }

    const references = [...employees, ...vehicle]

    if (state) {
      references.push(this.deps.logsRepository.requireRevision(props.id, state.revision))
    }

    return this.deps.logsRepository.save(log, props.key, references)
  }
}
