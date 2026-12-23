import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

/** 保存した置き場の版。 */
export type StoredInventoryLocation = Readonly<{
  id: string
  revision: number
  status: "active" | "closed"
  effective_on: string
}>

/** 保存した品目の版。 */
export type StoredInventoryItem = Readonly<{
  id: string
  revision: number
  unit: string
  negative_on_hand: "reject" | "allow"
  valuation_method: "moving_average" | "total_average" | null
  status: "active" | "discontinued"
  effective_on: string
}>

/** 保存した棚卸の版。 */
export type StoredInventoryStocktake = Readonly<{
  id: string
  revision: number
  location_id: string
  counted_on: string
  status: "counting" | "fixed"
}>

/** 増減に分ける入出庫。 */
type LedgerMovement = Readonly<{ id: string; effective_on: string }> &
  (
    | Readonly<{
        kind: "receipt"
        location_id: string
        lines: readonly Readonly<{
          item_id: string
          quantity: number
          unit: string
          unit_cost_yen: number | null
        }>[]
      }>
    | Readonly<{
        kind: "issue"
        location_id: string
        lines: readonly Readonly<{ item_id: string; quantity: number; unit: string }>[]
      }>
    | Readonly<{
        kind: "transfer"
        from_location_id: string
        to_location_id: string
        lines: readonly Readonly<{ item_id: string; quantity: number; unit: string }>[]
      }>
    | Readonly<{
        kind: "adjustment"
        location_id: string
        stocktake: Readonly<{ id: string }> | null
        lines: readonly Readonly<{ item_id: string; quantity: number; unit: string }>[]
      }>
  )

/**
 * 入出庫を品目と置き場ごとの増減に分けた一件。移動は出す置き場の減と入れる置き場の増の二件になる。データベースでは
 * `inventory_entries` に、入出庫を足したtriggerが同じ形で書く。
 */
export type InventoryEntry = Readonly<{
  movement_id: string
  line_index: number
  kind: LedgerMovement["kind"]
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
const balanceKey = (itemId: string, locationId: string) => `${itemId}:${locationId}`

/**
 * 有効日の付いた版の並び（版の番号の昇順で、有効日は前の版より前にならない）から、ある日に有効な版を選ぶ。各版は
 * 次の版の有効日の前日まで有効で、同じ有効日の版が続くときは後の版を当てる。有効な版が無ければ null。
 */
function versionOn<T extends Readonly<{ effective_on: string }>>(
  versions: readonly T[],
  date: string,
): T | null {
  for (const entry of versions.entries()) {
    const period = {
      startsOn: entry[1].effective_on,
      endsOn: versions[entry[0] + 1]?.effective_on ?? null,
    }
    if (new HalfOpenPeriod(period).containsDate(date)) {
      return entry[1]
    }
  }
  return null
}

/** 版の一覧を識別子ごとに、版の昇順でまとめる。 */
function groupVersions<T extends Readonly<{ id: string; revision: number }>>(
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
function entriesOf(movement: LedgerMovement, recordedAt: string): InventoryEntry[] {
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

/** ある日の終わりの、品目と置き場ごとの在庫の数。0の組も返す。 */
function onHandOn(entries: readonly InventoryEntry[], date: string): Map<string, number> {
  const balances = new Map<string, number>()
  for (const entry of entries) {
    if (entry.effective_on > date) {
      continue
    }
    const key = balanceKey(entry.item_id, entry.location_id)
    balances.set(key, (balances.get(key) ?? 0) + entry.quantity)
  }
  return balances
}

/**
 * 品目と置き場の組ごとに、増減のある日の終わりの在庫の数を順に求め、負になる最初の組の鍵を返す。一日の中の順序は
 * 問わず、日の終わりの数で確かめる。`keys` を渡すとその組だけを確かめる。
 */
function firstNegativeBalance(
  entries: readonly InventoryEntry[],
  keys?: ReadonlySet<string>,
): string | null {
  const byKey = new Map<string, Map<string, number>>()
  for (const entry of entries) {
    const key = balanceKey(entry.item_id, entry.location_id)
    if (keys && !keys.has(key)) {
      continue
    }
    const days = byKey.get(key) ?? new Map<string, number>()
    days.set(entry.effective_on, (days.get(entry.effective_on) ?? 0) + entry.quantity)
    byKey.set(key, days)
  }
  for (const entry of byKey) {
    let balance = 0
    for (const day of [...entry[1].keys()].toSorted()) {
      balance += entry[1].get(day) ?? 0
      if (balance < 0) {
        return entry[0]
      }
    }
  }
  return null
}

/**
 * 置き場とある日の増減を、確定した棚卸が締めているか。置き場で確定した棚卸のうち、数えた日がその日以後のものがあれば
 * 締めている。訂正の調整は自分の棚卸の識別子を持ち、その棚卸には締められない。
 */
function countedBy(
  stocktakes: ReadonlyMap<string, readonly StoredInventoryStocktake[]>,
  locationId: string,
  date: string,
  ownStocktakeId: string | null,
): string | null {
  for (const entry of stocktakes) {
    if (entry[0] === ownStocktakeId) {
      continue
    }
    const current = entry[1].at(-1)
    if (
      current?.location_id === locationId &&
      current.status === "fixed" &&
      current.counted_on >= date
    ) {
      return entry[0]
    }
  }
  return null
}
export const inventoryLedgerRules = Object.freeze({
  balanceKey,
  versionOn,
  groupVersions,
  entriesOf,
  onHandOn,
  firstNegativeBalance,
  countedBy,
})
