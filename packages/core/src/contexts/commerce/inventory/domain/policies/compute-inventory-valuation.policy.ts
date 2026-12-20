import { inventoryValuationRuleOn } from "@open-base/core/commerce/inventory/domain/catalogs/inventory-valuation-rule.catalog"
import {
  orderEntries,
  type InventoryEntry,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"

export type InventoryValuationFailure =
  | "inventory_valuation_rule_unavailable"
  | "inventory_valuation_cost_missing"
  | "inventory_valuation_negative"
  | "inventory_valuation_opening_required"

/**
 * 品目の評価。数量と金額は品目のすべての置き場の合計で、移動は数えない。単価は `amount_yen / quantity` の比で返し、
 * 割り切れない単価を丸めない。`rule_version` は当てた規則の版。
 */
export type InventoryValuation = Readonly<{
  method: "moving_average" | "total_average"
  rule_version: string
  rule_confirmed: boolean
  quantity: number
  amount_yen: number
  unit_cost: Readonly<{ amount_yen: number; quantity: number }> | null
}>

const toNumber = (value: bigint) => Number(value)

/** 払い出す金額。持つ金額を数量の比で分け、円未満を切り捨てる。端数は残る在庫の金額に残る。 */
const share = (amount: bigint, part: number, whole: number) =>
  (amount * BigInt(part)) / BigInt(whole)

/**
 * 移動平均法。ある日の終わりまでの増減を有効日と記録した順に当てる。入庫のたびに、そのときの在庫と入庫の数量と金額
 * から単価を改定する。出庫と減らす調整は、その時の単価で金額を減らし、増やす調整はその時の単価で金額を足す。単価の
 * 分からない入庫と、在庫が無いときの増やす調整は評価できない。在庫の合計が負になる時点があれば評価できない。
 */
export function computeMovingAverage(
  entries: readonly InventoryEntry[],
  asOf: string,
): InventoryValuation | InventoryValuationFailure {
  const rule = inventoryValuationRuleOn(asOf)
  if (!rule?.methods.includes("moving_average")) return "inventory_valuation_rule_unavailable"
  let quantity = 0
  let amount = 0n
  for (const entry of orderEntries(entries)) {
    if (entry.effective_on > asOf || entry.kind === "transfer") continue
    if (entry.kind === "receipt") {
      if (entry.unit_cost_yen === null) return "inventory_valuation_cost_missing"
      if (quantity < 0) return "inventory_valuation_negative"
      amount += BigInt(entry.unit_cost_yen) * BigInt(entry.quantity)
      quantity += entry.quantity
    } else if (entry.quantity > 0) {
      if (quantity <= 0) return "inventory_valuation_cost_missing"
      amount += share(amount, entry.quantity, quantity)
      quantity += entry.quantity
    } else {
      const out = -entry.quantity
      if (out > quantity) return "inventory_valuation_negative"
      amount = out === quantity ? 0n : amount - share(amount, out, quantity)
      quantity -= out
    }
  }
  return {
    method: "moving_average",
    rule_version: rule.id,
    rule_confirmed: rule.confirmed,
    quantity,
    amount_yen: toNumber(amount),
    unit_cost: quantity === 0 ? null : { amount_yen: toNumber(amount), quantity },
  }
}

/**
 * 総平均法。期首の在庫の数量と金額、期中の入庫の数量と金額を足し、総数量で割った単価で期末の在庫を評価する。期首の
 * 数量は期首の前日の終わりの在庫で、期首の金額は前の期の評価として呼び出し側が渡す。期首に在庫があるのに金額が無いか、
 * 期中に単価の分からない入庫があれば評価できない。期中の増やす調整は取得に数えず、期末の数量に入る。
 */
export function computeTotalAverage(
  entries: readonly InventoryEntry[],
  period: Readonly<{ starts_on: string; ends_on: string; opening_amount_yen: number | null }>,
): InventoryValuation | InventoryValuationFailure {
  const rule = inventoryValuationRuleOn(period.ends_on)
  if (!rule?.methods.includes("total_average")) return "inventory_valuation_rule_unavailable"
  let opening = 0
  let closing = 0
  let acquired = 0
  let cost = 0n
  for (const entry of entries) {
    if (entry.kind === "transfer" || entry.effective_on > period.ends_on) continue
    closing += entry.quantity
    if (entry.effective_on < period.starts_on) {
      opening += entry.quantity
      continue
    }
    if (entry.kind !== "receipt") continue
    if (entry.unit_cost_yen === null) return "inventory_valuation_cost_missing"
    acquired += entry.quantity
    cost += BigInt(entry.unit_cost_yen) * BigInt(entry.quantity)
  }
  if (opening < 0 || closing < 0) return "inventory_valuation_negative"
  if (opening > 0 && period.opening_amount_yen === null)
    return "inventory_valuation_opening_required"
  const total = opening + acquired
  const amount = BigInt(opening > 0 ? (period.opening_amount_yen ?? 0) : 0) + cost
  if (total === 0) {
    if (closing !== 0) return "inventory_valuation_cost_missing"
    return {
      method: "total_average",
      rule_version: rule.id,
      rule_confirmed: rule.confirmed,
      quantity: 0,
      amount_yen: 0,
      unit_cost: null,
    }
  }
  return {
    method: "total_average",
    rule_version: rule.id,
    rule_confirmed: rule.confirmed,
    quantity: closing,
    amount_yen: toNumber(share(amount, closing, total)),
    unit_cost: { amount_yen: toNumber(amount), quantity: total },
  }
}
