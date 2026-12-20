import { periodContainsDate } from "@open-base/core/lib/period/half-open-period"
import type {
  InventoryItemCommand,
  InventoryLocationCommand,
  InventoryMovementCommand,
  InventoryMovementKind,
  InventoryStocktakeCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"

/** 保存した版。版の番号と記録した時刻を持つ。 */
export type StoredVersion<T> = Readonly<Omit<T, "expected_revision">> &
  Readonly<{ revision: number; recorded_at: string }>

export type StoredInventoryLocation = StoredVersion<InventoryLocationCommand>
export type StoredInventoryItem = StoredVersion<InventoryItemCommand>
export type StoredInventoryStocktake = StoredVersion<InventoryStocktakeCommand>

/**
 * 入出庫を品目と置き場ごとの増減に分けた一件。移動は出す置き場の減と入れる置き場の増の二件になる。データベースでは
 * `inventory_entries` に、入出庫を足したtriggerが同じ形で書く。
 */
export type InventoryEntry = Readonly<{
  movement_id: string
  line_index: number
  kind: InventoryMovementKind
  item_id: string
  location_id: string
  effective_on: string
  quantity: number
  unit: string
  unit_cost_yen: number | null
  stocktake_id: string | null
  recorded_at: string
}>

/** 品目と置き場の組の鍵。 */
export const balanceKey = (itemId: string, locationId: string) => `${itemId}:${locationId}`

/**
 * 有効日の付いた版の並び（版の番号の昇順で、有効日は前の版より前にならない）から、ある日に有効な版を選ぶ。各版は
 * 次の版の有効日の前日まで有効で、同じ有効日の版が続くときは後の版を当てる。有効な版が無ければ null。
 */
export function versionOn<T extends Readonly<{ effective_on: string }>>(
  versions: readonly T[],
  date: string,
): T | null {
  for (const [index, version] of versions.entries()) {
    const period = {
      startsOn: version.effective_on,
      endsOn: versions[index + 1]?.effective_on ?? null,
    }
    if (periodContainsDate(period, date)) return version
  }
  return null
}

/** 版の一覧を識別子ごとに、版の昇順でまとめる。 */
export function groupVersions<T extends Readonly<{ id: string; revision: number }>>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>()
  for (const row of rows.toSorted((left, right) => left.revision - right.revision)) {
    const versions = grouped.get(row.id) ?? []
    versions.push(row)
    grouped.set(row.id, versions)
  }
  return grouped
}

/** 入出庫を品目と置き場ごとの増減に分ける。 */
export function entriesOf(
  movement: InventoryMovementCommand,
  recordedAt: string,
): InventoryEntry[] {
  const base = {
    movement_id: movement.id,
    kind: movement.kind,
    effective_on: movement.effective_on,
    recorded_at: recordedAt,
  }
  switch (movement.kind) {
    case "receipt":
      return movement.lines.map((line, index) => ({
        ...base,
        line_index: index,
        item_id: line.item_id,
        location_id: movement.location_id,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost_yen: line.unit_cost_yen,
        stocktake_id: null,
      }))
    case "issue":
      return movement.lines.map((line, index) => ({
        ...base,
        line_index: index,
        item_id: line.item_id,
        location_id: movement.location_id,
        quantity: -line.quantity,
        unit: line.unit,
        unit_cost_yen: null,
        stocktake_id: null,
      }))
    case "transfer":
      return movement.lines.flatMap((line, index) => [
        {
          ...base,
          line_index: index,
          item_id: line.item_id,
          location_id: movement.from_location_id,
          quantity: -line.quantity,
          unit: line.unit,
          unit_cost_yen: null,
          stocktake_id: null,
        },
        {
          ...base,
          line_index: index,
          item_id: line.item_id,
          location_id: movement.to_location_id,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost_yen: null,
          stocktake_id: null,
        },
      ])
    case "adjustment":
      return movement.lines.map((line, index) => ({
        ...base,
        line_index: index,
        item_id: line.item_id,
        location_id: movement.location_id,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost_yen: null,
        stocktake_id: movement.stocktake?.id ?? null,
      }))
  }
}

/** 増減を有効日の順に並べる。同じ有効日では記録した順、同じ記録では入出庫と行の順。 */
export function orderEntries<T extends InventoryEntry>(entries: readonly T[]): T[] {
  return entries.toSorted(
    (left, right) =>
      left.effective_on.localeCompare(right.effective_on) ||
      left.recorded_at.localeCompare(right.recorded_at) ||
      left.movement_id.localeCompare(right.movement_id) ||
      left.line_index - right.line_index ||
      left.quantity - right.quantity,
  )
}

/** ある日の終わりの、品目と置き場ごとの在庫の数。0の組も返す。 */
export function onHandOn(entries: readonly InventoryEntry[], date: string): Map<string, number> {
  const balances = new Map<string, number>()
  for (const entry of entries) {
    if (entry.effective_on > date) continue
    const key = balanceKey(entry.item_id, entry.location_id)
    balances.set(key, (balances.get(key) ?? 0) + entry.quantity)
  }
  return balances
}

/**
 * 品目と置き場の組ごとに、増減のある日の終わりの在庫の数を順に求め、負になる最初の組の鍵を返す。一日の中の順序は
 * 問わず、日の終わりの数で確かめる。`keys` を渡すとその組だけを確かめる。
 */
export function firstNegativeBalance(
  entries: readonly InventoryEntry[],
  keys?: ReadonlySet<string>,
): string | null {
  const byKey = new Map<string, Map<string, number>>()
  for (const entry of entries) {
    const key = balanceKey(entry.item_id, entry.location_id)
    if (keys && !keys.has(key)) continue
    const days = byKey.get(key) ?? new Map<string, number>()
    days.set(entry.effective_on, (days.get(entry.effective_on) ?? 0) + entry.quantity)
    byKey.set(key, days)
  }
  for (const [key, days] of byKey) {
    let balance = 0
    for (const day of [...days.keys()].toSorted()) {
      balance += days.get(day) ?? 0
      if (balance < 0) return key
    }
  }
  return null
}

/**
 * 置き場とある日の増減を、確定した棚卸が締めているか。置き場で確定した棚卸のうち、数えた日がその日以後のものがあれば
 * 締めている。訂正の調整は自分の棚卸の識別子を持ち、その棚卸には締められない。
 */
export function countedBy(
  stocktakes: ReadonlyMap<string, readonly StoredInventoryStocktake[]>,
  locationId: string,
  date: string,
  ownStocktakeId: string | null,
): string | null {
  for (const [id, versions] of stocktakes) {
    if (id === ownStocktakeId) continue
    const current = versions.at(-1)
    if (
      current?.location_id === locationId &&
      current.status === "fixed" &&
      current.counted_on >= date
    )
      return id
  }
  return null
}
