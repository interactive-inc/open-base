import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  inventoryLocationRepository: InventoryLocationRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 置き場を全ての版ごと消す。置き場は危険度の低い台帳の記録なので、閉鎖した置き場も、誤って登録した置き場も消せる。
 * 入出庫か棚卸が指す置き場は、入出庫と棚卸を追記だけの記録として残すため消さない。
 * 読んだ最新の版を前提にし、消したことは監査に残す。再送は無い記録として返す。
 */
export class DeleteInventoryLocation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.inventoryLocationRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("inventory_location_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("inventory_location_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("inventory_location_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
