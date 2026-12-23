import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryLocationEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-location.entity"
import { InventoryLocationChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-location-change.value"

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
    const loaded = await this.deps.inventoryLocationRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const closing = props.status === "closed"

    const entries = closing
      ? await this.deps.inventoryEntryAdapter.readEntries({ location_id: props.id })
      : []

    const location = InventoryLocationEntity.change(
      latest,
      new InventoryLocationChangeValue(omitKeys(props, ["key"])),
      { entries },
    )

    if (location instanceof ApplicationError) {
      return location
    }

    return this.deps.inventoryLocationRepository.save(location, props.key, entries.length)
  }
}
