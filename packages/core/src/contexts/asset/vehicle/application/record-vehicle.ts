import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"

type Deps = Readonly<{
  vehicleRepository: VehicleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  registration_number: string
  kind: "automobile" | "large_motorcycle" | "standard_motorcycle" | "moped"
  name: string
  capacity: number
  home_base: string
  holding: "other" | "owned" | "leased"
  holding_reference: string | null
  inspection_expires_on: string | null
  compulsory_insurance_expires_on: string | null
  voluntary_insurance_expires_on: string | null
  status: "in_service" | "out_of_service" | "disposed"
  effective_on: string
  reason: string | null
  key: string
  context: Readonly<{ today: string }>
}>

/**
 * 社用車の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも最新で
 * あることを同じバッチで確かめる。手放していない車両どうしで登録番号が重なれば、triggerが拒否して競合になる。
 */
export class RecordVehicle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.vehicleRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const vehicle = VehicleEntity.change(
      state?.vehicle ?? null,
      omitKeys(props, ["key", "context"]),
      props.context,
    )
    if (vehicle instanceof ApplicationError) return vehicle
    const references: WriteEffect[] = []
    if (state)
      references.push(this.deps.vehicleRepository.requireRevision(props.id, state.revision))
    return this.deps.vehicleRepository.save(vehicle, props.key, references)
  }
}
