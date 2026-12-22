import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"

type Deps = Readonly<{
  checksRepository: AlcoholCheckRepository
  detectorsRepository: AlcoholDetectorRepository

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
  phase: "before" | "after"
  driver_employee_id: string
  checker_employee_id: string
  vehicle_id: string
  checked_at: string
  observation: { method: "in_person" | "video" | "voice" | "other"; note: string | null }
  detector: { detector_id: string; result: "present" | "absent" } | null
  instruction: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
  key: string
}>

/**
 * 酒気帯びの有無の確認の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者と確認した人、
 * 車両を保存と同じバッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。検知器は版を消さないので、台帳にある
 * ことを読んで確かめ、triggerも同じ条件を確かめる。
 */
export class RecordAlcoholCheck {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.checksRepository.load(props.id, props.key)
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

    const detector = props.detector
      ? await this.deps.detectorsRepository.readState(props.detector.detector_id)
      : null

    const check = AlcoholCheckEntity.change(state?.check ?? null, omitKeys(props, ["key"]), {
      today: this.deps.today,
      now: this.deps.now,
      detector: detector?.detector ?? null,
    })

    if (check instanceof ApplicationError) {
      return check
    }

    const employees = await this.deps.checkEmployees([
      ...new Set([props.driver_employee_id, props.checker_employee_id]),
    ])

    if (employees instanceof ApplicationError) {
      return employees
    }

    const vehicle = await this.deps.checkVehicle(props.vehicle_id)

    if (vehicle instanceof ApplicationError) {
      return vehicle
    }

    const references = [...employees, ...vehicle]

    if (state) {
      references.push(this.deps.checksRepository.requireRevision(props.id, state.revision))
    }

    return this.deps.checksRepository.save(check, props.key, references)
  }
}
