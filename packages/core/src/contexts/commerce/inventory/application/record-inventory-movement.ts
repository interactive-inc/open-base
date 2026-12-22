import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { inventoryLedgerRules } from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

type Deps = Readonly<{
  references?: readonly WriteEffect[]

  inventoryMovementRepository: InventoryMovementRepository
  inventoryItemRepository: InventoryItemRepository
  inventoryLocationRepository: InventoryLocationRepository
  inventoryStocktakeRepository: InventoryStocktakeRepository
  inventoryEntryAdapter: InventoryEntryAdapter

  /** 合成側が用意する、会社の今日。 */
  today: string
}>

type Props = Readonly<
  (
    | {
        kind: "receipt"
        location_id: string
        purchase_id: string | null
        lines: { item_id: string; quantity: number; unit: string; unit_cost_yen: number | null }[]
        id: string
        expected_revision: 0
        effective_on: string
        reason: string
        evidence: (
          | { type: "attachment"; attachment_id: string; sha256: string }
          | { type: "document"; description: string }
        )[]
      }
    | {
        kind: "issue"
        location_id: string
        order_id: string | null
        lines: { item_id: string; quantity: number; unit: string }[]
        id: string
        expected_revision: 0
        effective_on: string
        reason: string
        evidence: (
          | { type: "attachment"; attachment_id: string; sha256: string }
          | { type: "document"; description: string }
        )[]
      }
    | {
        kind: "transfer"
        from_location_id: string
        to_location_id: string
        lines: { item_id: string; quantity: number; unit: string }[]
        id: string
        expected_revision: 0
        effective_on: string
        reason: string
        evidence: (
          | { type: "attachment"; attachment_id: string; sha256: string }
          | { type: "document"; description: string }
        )[]
      }
    | {
        kind: "adjustment"
        location_id: string
        cause: "other" | "count_difference" | "damage" | "loss" | "found"
        stocktake: { id: string; revision: number } | null
        lines: { item_id: string; quantity: number; unit: string }[]
        id: string
        expected_revision: 0
        effective_on: string
        reason: string
        evidence: (
          | { type: "attachment"; attachment_id: string; sha256: string }
          | { type: "document"; description: string }
        )[]
      }
  ) & {
    key: string
  }
>

/**
 * 入出庫を一件記録する。同じ冪等キーの再送は記録済みの入出庫を返し、内容が違えば拒否する。同じ識別子の入出庫は足さない。
 * 行の品目、置き場、置き場の棚卸、触れる品目と置き場の組の増減を読んで確かめ、読んだ増減の数が保存の時にも変わって
 * いないことを同じバッチで確かめる。入庫が指す購買、出庫が指す受注は、合成側が各所有者の公開操作で確かめ、その文を
 * `references` に渡す。負の在庫と締めた期間への記録はtriggerも拒む。
 */
export class RecordInventoryMovement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.inventoryMovementRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("inventory_movement_exists")
    const projected = inventoryLedgerRules.entriesOf(props, "")
    const pairs = [
      ...new Map(
        projected.map((entry) => [
          `${entry.item_id}:${entry.location_id}`,
          { item_id: entry.item_id, location_id: entry.location_id },
        ]),
      ).values(),
    ]
    const locationIds = [...new Set(projected.map((entry) => entry.location_id))]
    const results = await Promise.all([
      this.deps.inventoryItemRepository.readVersions(projected.map((entry) => entry.item_id)),
      this.deps.inventoryLocationRepository.readVersions(locationIds),
      this.deps.inventoryStocktakeRepository.readAtLocations(locationIds),
      this.deps.inventoryEntryAdapter.readEntries({ pairs }),
    ])
    const items = results[0]
    const locations = results[1]
    const stocktakes = results[2]
    const entries = results[3]
    const movement = InventoryMovementEntity.record(omitKeys(props, ["key"]), {
      today: this.deps.today,
      items,
      locations,
      stocktakes,
      entries,
    })
    if (movement instanceof ApplicationError) return movement
    return this.deps.inventoryMovementRepository.save(movement, props.key, [
      ...(this.deps.references ?? []),
      this.deps.inventoryEntryAdapter.requireCount({ pairs }, entries.length),
    ])
  }
}
