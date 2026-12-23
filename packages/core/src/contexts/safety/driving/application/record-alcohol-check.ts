import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"

type Deps = Readonly<{
  checksRepository: AlcoholCheckRepository
  detectorsRepository: AlcoholDetectorRepository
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
  /** 運転者と確認した人が、どちらもCompanyの名簿にいるか。在籍を求めるかは入口が決め、読んで渡す。 */
  areEmployeesRegistered: boolean
  /** 車両が社用車の台帳にあるか。 */
  isVehicleRegistered: boolean
  today: string
  now: Date
}>

/**
 * 酒気帯びの有無の確認の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。運転者と確認した人が
 * 名簿に、車両と検知器が台帳にあることを確かめる。検知器は版を消さず、triggerも同じ条件を確かめる。
 */
export class RecordAlcoholCheck {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AlcoholCheckChangeValue(
      omitKeys(props, ["key", "areEmployeesRegistered", "isVehicleRegistered", "today", "now"]),
    )

    const loaded = await this.deps.checksRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const detector = props.detector
      ? await this.deps.detectorsRepository.readState(props.detector.detector_id)
      : null

    const context = {
      today: props.today,
      now: props.now,
      detector,
    }

    const check = loaded.state
      ? loaded.state.change(command, context)
      : AlcoholCheckEntity.open(command, context)

    if (check instanceof ApplicationError) {
      return check
    }

    if (!props.areEmployeesRegistered) {
      return new NotFoundError("employee_not_found")
    }

    if (!props.isVehicleRegistered) {
      return new NotFoundError("vehicle_not_found")
    }

    return this.deps.checksRepository.save(check, props.key)
  }
}
