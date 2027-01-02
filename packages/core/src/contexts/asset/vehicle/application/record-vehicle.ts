import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import { VehicleChangeValue } from "@open-base/core/asset/vehicle/domain/values/vehicle-change.value"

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
  verification?:
    | {
        evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
        checked_on: string
      }
    | undefined
  key: string
  context: Readonly<{ today: string }>
}>

/**
 * 社用車の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ後に別の
 * 版が足されていれば、版の番号の重なりで競合になる。手放していない車両どうしで登録番号が重なれば、triggerが拒否して競合になる。
 */
export class RecordVehicle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new VehicleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      registration_number: props.registration_number,
      kind: props.kind,
      name: props.name,
      capacity: props.capacity,
      home_base: props.home_base,
      holding: props.holding,
      holding_reference: props.holding_reference,
      inspection_expires_on: props.inspection_expires_on,
      compulsory_insurance_expires_on: props.compulsory_insurance_expires_on,
      voluntary_insurance_expires_on: props.voluntary_insurance_expires_on,
      status: props.status,
      effective_on: props.effective_on,
      reason: props.reason,
      verification: props.verification,
    })

    const loaded = await this.deps.vehicleRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const vehicle = loaded.latest
      ? loaded.latest.change(command, props.context)
      : VehicleEntity.open(command, props.context)

    if (vehicle instanceof ApplicationError) {
      return vehicle
    }

    if (command.verification && command.verification.checked_on > props.context.today) {
      return new ConflictError("vehicle_checked_in_future")
    }

    return this.deps.vehicleRepository.save(vehicle, props.key)
  }
}
