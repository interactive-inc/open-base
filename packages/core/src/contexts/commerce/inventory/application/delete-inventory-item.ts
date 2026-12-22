import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  inventoryItemRepository: InventoryItemRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 在庫の品目を全ての版ごと消す。品目は危険度の低い台帳の記録なので、取扱終了の品目も、誤って登録した品目も消せる。
 * 入出庫か棚卸が指す品目は、入出庫と棚卸を追記だけの記録として残すため消さない。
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
    const result = await this.deps.inventoryItemRepository.delete(new RevisionToDelete(props))
    if (result === "catalog_record_unavailable") return "inventory_item_unavailable"
    if (result === "catalog_record_referenced") return "inventory_item_referenced"
    if (typeof result === "string") return "inventory_item_revision_conflict"
    return result
  }
}
