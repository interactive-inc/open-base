import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { InventoryLocationEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-location.entity"
import { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"

type Deps = Readonly<{
  inventoryLocationRepository: InventoryLocationRepository
  inventoryEntryAdapter: InventoryEntryAdapter
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code: string | null
  status: "active" | "closed"
  effective_on: string
  reason?: string | undefined
  key: string
}>

/**
 * 置き場の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。閉鎖する版は置き場の増減を読んで
 * 在庫が残っていないことを確かめ、読んだ増減の数が保存の時にも変わっていないことを同じバッチで確かめる。
 */
export class RecordInventoryLocation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new InventoryLocationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      code: props.code,
      status: props.status,
      effective_on: props.effective_on,
      reason: props.reason,
    })

    const loaded = await this.deps.inventoryLocationRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const ledger =
      props.status === "closed"
        ? await this.deps.inventoryEntryAdapter.readLedger({ location_id: command.id })
        : new InventoryLedgerValue({ entries: [] })

    const location = loaded.latest
      ? loaded.latest.change(command, ledger)
      : InventoryLocationEntity.open(command, ledger)

    if (location instanceof ApplicationError) {
      return location
    }

    return this.deps.inventoryLocationRepository.save(location, props.key, ledger.entries.length)
  }
}
