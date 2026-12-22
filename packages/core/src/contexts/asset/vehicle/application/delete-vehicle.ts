import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  vehicleRepository: VehicleRepository

  /** 合成側が他の業務の公開操作から用意する。 */

  /** 運転の記録など他の業務の記録がこの車両を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (vehicleId: string) => readonly WriteEffect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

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
    const command = new RevisionToDelete(props)

    const result = await this.deps.vehicleRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

    if (result instanceof NotFoundError) {
      return new NotFoundError("vehicle_unavailable", undefined, { cause: result })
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
