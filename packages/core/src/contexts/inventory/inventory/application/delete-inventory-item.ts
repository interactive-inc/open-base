import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  inventoryItemRepository: InventoryItemRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 購買のどれかの版の明細が品目を指しているか。 */
  isReferenced: boolean
}>

/**
 * 在庫の品目を全ての版ごと消す。品目は危険度の低い台帳の記録なので、取扱終了の品目も、誤って登録した品目も消せる。
 * 入出庫、棚卸、購買の明細が指す品目は、指す側を追記だけの記録として残すため消さない。
 * 読んだ最新の版を前提にし、消したことは監査に残す。再送は無い記録として返す。
 */
export class DeleteInventoryItem {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.isReferenced) {
      return new ConflictError("inventory_item_referenced")
    }

    const result = await this.deps.inventoryItemRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
    )

    if (result instanceof NotFoundError) {
      return new NotFoundError("inventory_item_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("inventory_item_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("inventory_item_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
