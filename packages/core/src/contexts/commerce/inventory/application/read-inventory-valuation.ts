import { z } from "zod"
import {
  computeMovingAverage,
  computeTotalAverage,
} from "@open-base/core/commerce/inventory/domain/policies/compute-inventory-valuation.policy"
import { versionOn } from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"

type Context = Readonly<{
  items: Pick<InventoryItemRepository, "readVersions" | "disclose">
  entries: Pick<InventoryEntryAdapter, "readEntries">
}>

export const inventoryValuationQuerySchema = z
  .strictObject({
    item_id: z.uuid().lowercase(),
    as_of: z.iso.date(),
    /** 総平均法の期の最初の日。移動平均法では null。 */
    period_starts_on: z.iso.date().nullable(),
    /** 総平均法の期首の在庫の金額。前の期の評価として呼び出し側が渡す。 */
    opening_amount_yen: z.number().int().min(0).nullable(),
  })
  .refine(
    (query) => query.period_starts_on === null || query.period_starts_on <= query.as_of,
    "the period starts on or before the date",
  )

/**
 * 品目の評価を求める。方法はその日に有効な品目の版が決め、版に方法が無ければ評価しない。移動平均法はその日の終わりの
 * 在庫と金額、総平均法は期の最初の日からその日までを期として期末の在庫と金額を返す。数量と単価は記録した値だけを使い、
 * 結果に当てた規則の版と品目の版を残す。読んだ品目の識別子と版を監査に残す。
 */
export async function readInventoryValuation(
  c: Context,
  input: z.input<typeof inventoryValuationQuerySchema>,
) {
  const query = inventoryValuationQuerySchema.parse(input)
  const versions = (await c.items.readVersions([query.item_id])).get(query.item_id)
  if (!versions?.length) return "inventory_item_not_found"
  const item = versionOn(versions, query.as_of)
  if (!item) return "inventory_item_not_effective"
  if (item.valuation_method === null) return "inventory_valuation_method_unset"
  if (item.valuation_method === "total_average" && query.period_starts_on === null)
    return "inventory_valuation_period_required"
  const entries = await c.entries.readEntries({ item_id: query.item_id })
  const valuation =
    item.valuation_method === "moving_average"
      ? computeMovingAverage(entries, query.as_of)
      : computeTotalAverage(entries, {
          starts_on: query.period_starts_on ?? query.as_of,
          ends_on: query.as_of,
          opening_amount_yen: query.opening_amount_yen,
        })
  if (typeof valuation === "string") return valuation
  await c.items.disclose([{ id: item.id, revision: item.revision }])
  return {
    item_id: item.id,
    item_revision: item.revision,
    as_of: query.as_of,
    period_starts_on: item.valuation_method === "total_average" ? query.period_starts_on : null,
    unit: item.unit,
    ...valuation,
  }
}
