import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import type { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"

type Props = Readonly<{ version: InventoryLocationChangeValue }>

/**
 * 置き場の版。有効日は前の版より前にしない。閉鎖する版は、閉鎖する日から後の増減が無く、閉鎖する日の終わりにどの品目の
 * 在庫も0のときだけ足せる。閉鎖した置き場を後の版で使用中に戻してよい。
 */
export class InventoryLocationEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。`ledger` は置き場の記録済みのすべての増減で、閉鎖する版だけが使う。 */
  static open(command: InventoryLocationChangeValue, ledger: InventoryLedgerValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("inventory_location_revision_conflict")
    }

    if (InventoryLocationEntity.blocksClosing(command, ledger)) {
      return new ConflictError("inventory_location_not_empty")
    }

    return new InventoryLocationEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: InventoryLocationChangeValue, ledger: InventoryLedgerValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inventory_location_revision_conflict")
    }

    if (command.effective_on < this.version.effective_on) {
      return new ConflictError("inventory_location_effective_backward")
    }

    if (InventoryLocationEntity.blocksClosing(command, ledger)) {
      return new ConflictError("inventory_location_not_empty")
    }

    return new InventoryLocationEntity({ version: command })
  }

  /** 閉鎖する版で、閉鎖する日から後の増減か、閉鎖する日の終わりの在庫が残っているか。 */
  private static blocksClosing(
    command: InventoryLocationChangeValue,
    ledger: InventoryLedgerValue,
  ) {
    return (
      command.status === "closed" &&
      (ledger.entries.some((entry) => entry.effective_on >= command.effective_on) ||
        [...ledger.onHandOn(command.effective_on, "trace").values()].some(
          (quantity) => quantity !== 0,
        ))
    )
  }
}
