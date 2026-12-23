import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import type { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"

type Deps = Readonly<{
  detectorsRepository: AlcoholDetectorRepository
  maintenancesRepository: DetectorMaintenanceRepository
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
  /** 行った従業員がCompanyの名簿にいるか。在籍を求めるかは入口が決め、読んで渡す。 */
  isEmployeeRegistered: boolean
  today: string
}>

/**
 * 検知器の点検と手入れの版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。行った従業員が
 * 名簿に、検知器が台帳にあることを確かめる。
 */
export class RecordDetectorMaintenance {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new DetectorMaintenanceChangeValue(
      omitKeys(props, ["key", "isEmployeeRegistered", "today"]),
    )

    const loaded = await this.deps.maintenancesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const detector = await this.deps.detectorsRepository.readState(props.detector_id)

    const context = {
      today: props.today,
      detector,
    }

    const maintenance = loaded.state
      ? loaded.state.change(command, context)
      : DetectorMaintenanceEntity.open(command, context)

    if (maintenance instanceof ApplicationError) {
      return maintenance
    }

    if (!props.isEmployeeRegistered) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.maintenancesRepository.save(maintenance, props.key)
  }
}
