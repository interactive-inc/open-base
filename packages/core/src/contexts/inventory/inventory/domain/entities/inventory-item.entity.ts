import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import type { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"

type Props = Readonly<{ version: InventoryItemChangeValue }>

/**
 * 在庫の品目の版。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。指す商品の版は進めてよい。
 * 負の在庫を拒む版は、記録済みの増減のどの日の終わりにも負の在庫が無いときだけ足せる。取扱終了の版は、その日から後の
 * 入庫が無いときだけ足せる。指す商品が実在するかは確かめず、合成側が商品の公開操作で確かめる。
 */
export class InventoryItemEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: InventoryItemChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("inventory_item_revision_conflict")
    }

    return new InventoryItemEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。`ledger` は品目の記録済みのすべての増減。 */
  change(command: InventoryItemChangeValue, ledger: InventoryLedgerValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inventory_item_revision_conflict")
    }

    if (command.effective_on < this.version.effective_on) {
      return new ConflictError("inventory_item_effective_backward")
    }

    if (command.offering.id !== this.version.offering.id || command.unit !== this.version.unit) {
      return new ConflictError("inventory_item_identity_fixed")
    }

    if (command.negative_on_hand === "reject" && ledger.hasNegativeBalance()) {
      return new ConflictError("inventory_on_hand_negative")
    }

    if (
      command.status === "discontinued" &&
      ledger.entries.some(
        (entry) => entry.kind === "receipt" && entry.effective_on >= command.effective_on,
      )
    ) {
      return new ConflictError("inventory_item_received_after_discontinued")
    }

    return new InventoryItemEntity({ version: command })
  }
}
