import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import type { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"

type Deps = Readonly<{
  detectorsRepository: AlcoholDetectorRepository
  maintenancesRepository: DetectorMaintenanceRepository

  /** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */

  today: string
  /**
   * 従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。在籍を求めるかは合成側が
   * 決める。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly WriteEffect[] | NotFoundError>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  detector_id: string
  performed_on: string
  performer_employee_id: string
  kind: "other" | "operation_check" | "negative_check" | "positive_check" | "repair" | "replacement"
  result: "working" | "not_working"
  note: string | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
  key: string
}>

/**
 * 検知器の点検と手入れの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。行った従業員を保存と
 * 同じバッチで確かめ、読んだ版が保存の時にも最新であることを確かめる。検知器は台帳にあることを読んで確かめる。
 */
export class RecordDetectorMaintenance {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.maintenancesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const detector = await this.deps.detectorsRepository.readState(props.detector_id)
    const maintenance = DetectorMaintenanceEntity.change(
      state?.maintenance ?? null,
      omitKeys(props, ["key"]),
      {
        today: this.deps.today,
        detector: detector?.detector ?? null,
      },
    )
    if (maintenance instanceof ApplicationError) return maintenance
    const employees = await this.deps.checkEmployees([props.performer_employee_id])
    if (employees instanceof ApplicationError) return employees
    const references = [...employees]
    if (state)
      references.push(this.deps.maintenancesRepository.requireRevision(props.id, state.revision))
    return this.deps.maintenancesRepository.save(maintenance, props.key, references)
  }
}
