import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import {
  type InventoryEntry,
  type StoredInventoryItem,
  type StoredInventoryLocation,
  type StoredInventoryStocktake,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

type ItemSnapshot = ReturnType<typeof InventoryItemRepository.revisionOf>
type LocationSnapshot = ReturnType<typeof InventoryLocationRepository.revisionOf>
type MovementSnapshot = ReturnType<typeof InventoryMovementRepository.revisionOf>
type StocktakeSnapshot = ReturnType<typeof InventoryStocktakeRepository.revisionOf>

export const today = "2027-04-10"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `eeeeeeee-eeee-4eee-8eee-${sequence.toString(16).padStart(12, "0")}`
}

/** 使用中の置き場の最初の版。 */
export function locationOf(extra: Partial<LocationSnapshot> = {}): LocationSnapshot {
  return {
    id: nextId(),
    expected_revision: 0,
    name: "Main warehouse",
    code: null,
    status: "active",
    effective_on: "2027-01-01",
    reason: "Opened",
    ...extra,
  }
}

/** 個数で数える取扱中の品目の最初の版。負の在庫を拒み、移動平均法で評価する。 */
export function itemOf(extra: Partial<ItemSnapshot> = {}): ItemSnapshot {
  return {
    id: nextId(),
    expected_revision: 0,
    offering: { id: nextId(), revision: 1 },
    name: "Example item",
    code: null,
    unit: "piece",
    negative_on_hand: "reject",
    valuation_method: "moving_average",
    status: "active",
    effective_on: "2027-01-01",
    reason: "Started",
    ...extra,
  }
}

const movementBase = (effectiveOn: string) => ({
  id: nextId(),
  expected_revision: 0 as const,
  effective_on: effectiveOn,
  reason: "Delivery note",
  evidence: [],
})

export function receiptOf(
  locationId: string,
  effectiveOn: string,
  lines: Array<{ item_id: string; quantity: number; unit_cost_yen?: number | null }>,
): Extract<MovementSnapshot, { kind: "receipt" }> {
  return {
    ...movementBase(effectiveOn),
    kind: "receipt",
    location_id: locationId,
    purchase_id: null,
    lines: lines.map((line) => ({
      item_id: line.item_id,
      quantity: line.quantity,
      unit: "piece",
      unit_cost_yen: line.unit_cost_yen ?? null,
    })),
  }
}

export function issueOf(
  locationId: string,
  effectiveOn: string,
  lines: Array<{ item_id: string; quantity: number }>,
): Extract<MovementSnapshot, { kind: "issue" }> {
  return {
    ...movementBase(effectiveOn),
    kind: "issue",
    location_id: locationId,
    order_id: null,
    lines: lines.map((line) => ({ ...line, unit: "piece" })),
  }
}

export function transferOf(
  fromLocationId: string,
  toLocationId: string,
  effectiveOn: string,
  lines: Array<{ item_id: string; quantity: number }>,
): Extract<MovementSnapshot, { kind: "transfer" }> {
  return {
    ...movementBase(effectiveOn),
    kind: "transfer",
    from_location_id: fromLocationId,
    to_location_id: toLocationId,
    lines: lines.map((line) => ({ ...line, unit: "piece" })),
  }
}

export function adjustmentOf(
  locationId: string,
  effectiveOn: string,
  lines: Array<{ item_id: string; quantity: number }>,
): Extract<MovementSnapshot, { kind: "adjustment" }> {
  return {
    ...movementBase(effectiveOn),
    kind: "adjustment",
    location_id: locationId,
    cause: "damage",
    stocktake: null,
    lines: lines.map((line) => ({ ...line, unit: "piece" })),
  }
}

export function stocktakeOf(
  locationId: string,
  countedOn: string,
  lines: Array<{ item_id: string; counted_quantity: number }>,
  extra: Partial<StocktakeSnapshot> = {},
): StocktakeSnapshot {
  return {
    id: nextId(),
    expected_revision: 0,
    location_id: locationId,
    counted_on: countedOn,
    status: "counting",
    lines: lines.map((line) => ({ ...line, unit: "piece" })),
    adjustment_id: null,
    reason: "Month end count",
    ...extra,
  }
}

/** 保存した版にする。 */
export function stored<T extends { expected_revision: number }>(
  command: T,
  recordedAt = "2027-01-01T00:00:00.000Z",
) {
  return { ...command, revision: command.expected_revision + 1, recorded_at: recordedAt }
}

/** 記録済みの台帳。版は記録した順に並べる。 */
export function ledgerOf(
  input: Readonly<{
    items?: ItemSnapshot[]
    locations?: LocationSnapshot[]
    stocktakes?: StocktakeSnapshot[]
    movements?: MovementSnapshot[]
  }>,
) {
  const entries: InventoryEntry[] = (input.movements ?? []).flatMap((movement, index) =>
    inventoryLedgerRules.entriesOf(
      movement,
      `2027-01-01T00:00:${String(index).padStart(2, "0")}.000Z`,
    ),
  )
  return {
    today,
    items: inventoryLedgerRules.groupVersions<StoredInventoryItem>(
      (input.items ?? []).map((item) => stored(item)),
    ),
    locations: inventoryLedgerRules.groupVersions<StoredInventoryLocation>(
      (input.locations ?? []).map((location) => stored(location)),
    ),
    stocktakes: inventoryLedgerRules.groupVersions<StoredInventoryStocktake>(
      (input.stocktakes ?? []).map((stocktake) => stored(stocktake)),
    ),
    entries,
  }
}
