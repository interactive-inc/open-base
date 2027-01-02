import { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"
import { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"
import { InventoryItemEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-item.entity"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"
import { InventoryLocationEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-location.entity"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"
import { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"
import { InventoryStocktakeEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-stocktake.entity"

type ItemFields = ConstructorParameters<typeof InventoryItemChangeValue>[0]
type LocationFields = ConstructorParameters<typeof InventoryLocationChangeValue>[0]
type MovementFields = ConstructorParameters<typeof InventoryMovementChangeValue>[0]
type StocktakeFields = ConstructorParameters<typeof InventoryStocktakeChangeValue>[0]

export const today = "2027-04-10"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `eeeeeeee-eeee-4eee-8eee-${sequence.toString(16).padStart(12, "0")}`
}

/** 使用中の置き場の最初の版。 */
export function locationOf(extra: Partial<LocationFields> = {}): LocationFields {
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
export function itemOf(extra: Partial<ItemFields> = {}): ItemFields {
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
): Extract<MovementFields, { kind: "receipt" }> {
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
): Extract<MovementFields, { kind: "issue" }> {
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
): Extract<MovementFields, { kind: "transfer" }> {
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
): Extract<MovementFields, { kind: "adjustment" }> {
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
  extra: Partial<StocktakeFields> = {},
): StocktakeFields {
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

/** 入出庫を、記録した時刻を付けた増減に分ける。 */
export function entriesOf(movement: MovementFields, recordedAt: string) {
  return new InventoryMovementChangeValue(movement).entriesAt(recordedAt)
}

type Recorded = Readonly<{
  items?: ItemFields[]
  locations?: LocationFields[]
  stocktakes?: StocktakeFields[]
  movements?: MovementFields[]
}>

/** 記録済みの台帳。版は記録した順に並べる。 */
export function ledgerOf(input: Recorded) {
  return {
    today,
    items: (input.items ?? []).map(
      (item) => new InventoryItemEntity({ version: new InventoryItemChangeValue(item) }),
    ),
    locations: (input.locations ?? []).map(
      (location) =>
        new InventoryLocationEntity({ version: new InventoryLocationChangeValue(location) }),
    ),
    stocktakes: (input.stocktakes ?? []).map(
      (stocktake) =>
        new InventoryStocktakeEntity({
          version: new InventoryStocktakeChangeValue(stocktake),
          adjustment: null,
        }),
    ),
    ledger: new InventoryLedgerValue({
      entries: (input.movements ?? []).flatMap((movement, index) =>
        entriesOf(movement, `2027-01-01T00:00:${String(index).padStart(2, "0")}.000Z`),
      ),
    }),
  }
}

/** 記録済みの台帳から、入出庫と棚卸を確かめるための帳簿を組み立てる。 */
export function bookOf(input: Recorded) {
  return new InventoryBookValue(ledgerOf(input))
}
