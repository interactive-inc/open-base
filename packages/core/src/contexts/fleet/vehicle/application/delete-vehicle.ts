import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { VehicleRepository } from "@open-base/core/fleet/vehicle/infrastructure/repositories/vehicle.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  vehicleRepository: VehicleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 酒気帯びの確認か運転の日誌のどれかの版が車両を指しているか。指す側は上の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
  drivingGuard?: Parameters<VehicleRepository["delete"]>[1]
}>

/**
 * 車両を全ての版ごと消す。社用車は危険度の低い記録なので、手放した車両も誤って登録した車両も消せる。酒気帯びの確認と
 * 運転の日誌のどれかの版が車両を指している間は消さない。運転の記録は法令が保存を求める記録なので、こちらからは消さない。
 * 読んだ最新の版を前提にする。再送は無い車両として返す。
 */
export class DeleteVehicle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    const latestRevision = await this.deps.vehicleRepository.latestRevision(command.id)

    if (latestRevision === null) {
      return new NotFoundError("vehicle_not_found")
    }

    if (latestRevision !== command.expected_revision) {
      return new ConflictError("vehicle_revision_conflict")
    }

    if (props.isReferenced) {
      return new ConflictError("vehicle_referenced")
    }

    const result = await this.deps.vehicleRepository.delete(command, props.drivingGuard)

    if (result instanceof NotFoundError) {
      return new NotFoundError("vehicle_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("vehicle_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("vehicle_referenced", undefined, { cause: result })
    }

    return result
  }
}
