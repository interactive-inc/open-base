import { ConflictError } from "@open-base/core/lib/errors"
import { InventoryValuationRules } from "@open-base/core/commerce/inventory/lib/valuation/inventory-valuation.rule"

type ValuationEntry = Readonly<{
  movement_id: string
  line_index: number
  kind: "receipt" | "issue" | "transfer" | "adjustment"
  effective_on: string
  recorded_at: string
  quantity: number
  unit_cost_yen: number | null
}>

/**
 * 品目の評価。数量と金額は品目のすべての置き場の合計で、移動は数えない。単価は `amount_yen / quantity` の比で返し、
 * 割り切れない単価を丸めない。`rule_version` は当てた規則の版。
 */
type InventoryValuation = Readonly<{
  method: "moving_average" | "total_average"
  rule_version: string
  rule_confirmed: boolean
  quantity: number
  amount_yen: number
  unit_cost: Readonly<{ amount_yen: number; quantity: number }> | null
}>

export class InventoryValuationCalculator {
  private constructor() {}

  /** 増減を有効日の順に並べる。同じ有効日では記録した順、同じ記録では入出庫と行の順。 */
  private static orderEntries<T extends ValuationEntry>(entries: readonly T[]): T[] {
    return entries.toSorted(
      (left, right) =>
        left.effective_on.localeCompare(right.effective_on) ||
        left.recorded_at.localeCompare(right.recorded_at) ||
        left.movement_id.localeCompare(right.movement_id) ||
        left.line_index - right.line_index ||
        left.quantity - right.quantity,
    )
  }

  private static readonly toNumber = (value: bigint) => Number(value)

  /** 払い出す金額。持つ金額を数量の比で分け、円未満を切り捨てる。端数は残る在庫の金額に残る。 */
  private static readonly share = (amount: bigint, part: number, whole: number) =>
    (amount * BigInt(part)) / BigInt(whole)

  /**
   * 移動平均法。ある日の終わりまでの増減を有効日と記録した順に当てる。入庫のたびに、そのときの在庫と入庫の数量と金額
   * から単価を改定する。出庫と減らす調整は、その時の単価で金額を減らし、増やす調整はその時の単価で金額を足す。単価の
   * 分からない入庫と、在庫が無いときの増やす調整は評価できない。在庫の合計が負になる時点があれば評価できない。
   */
  static computeMovingAverage(
    entries: readonly ValuationEntry[],
    asOf: string,
  ): InventoryValuation | ConflictError {
    const rule = InventoryValuationRules.inventoryValuationRuleOn(asOf)

    if (!rule?.methods.includes("moving_average")) {
      return new ConflictError("inventory_valuation_rule_unavailable")
    }

    let quantity = 0
    let amount = 0n

    for (const entry of InventoryValuationCalculator.orderEntries(entries)) {
      if (entry.effective_on > asOf || entry.kind === "transfer") {
        continue
      }

      if (entry.kind === "receipt") {
        if (entry.unit_cost_yen === null) {
          return new ConflictError("inventory_valuation_cost_missing")
        }

        if (quantity < 0) {
          return new ConflictError("inventory_valuation_negative")
        }

        amount += BigInt(entry.unit_cost_yen) * BigInt(entry.quantity)
        quantity += entry.quantity
      } else if (entry.quantity > 0) {
        if (quantity <= 0) {
          return new ConflictError("inventory_valuation_cost_missing")
        }

        amount += InventoryValuationCalculator.share(amount, entry.quantity, quantity)
        quantity += entry.quantity
      } else {
        const out = -entry.quantity

        if (out > quantity) {
          return new ConflictError("inventory_valuation_negative")
        }

        amount =
          out === quantity ? 0n : amount - InventoryValuationCalculator.share(amount, out, quantity)

        quantity -= out
      }
    }

    return {
      method: "moving_average",
      rule_version: rule.id,
      rule_confirmed: rule.confirmed,
      quantity,
      amount_yen: InventoryValuationCalculator.toNumber(amount),
      unit_cost:
        quantity === 0
          ? null
          : { amount_yen: InventoryValuationCalculator.toNumber(amount), quantity },
    }
  }

  /**
   * 総平均法。期首の在庫の数量と金額、期中の入庫の数量と金額を足し、総数量で割った単価で期末の在庫を評価する。期首の
   * 数量は期首の前日の終わりの在庫で、期首の金額は前の期の評価として呼び出し側が渡す。期首に在庫があるのに金額が無いか、
   * 期中に単価の分からない入庫があれば評価できない。期中の増やす調整は取得に数えず、期末の数量に入る。
   */
  static computeTotalAverage(
    entries: readonly ValuationEntry[],
    period: Readonly<{ starts_on: string; ends_on: string; opening_amount_yen: number | null }>,
  ): InventoryValuation | ConflictError {
    const rule = InventoryValuationRules.inventoryValuationRuleOn(period.ends_on)

    if (!rule?.methods.includes("total_average")) {
      return new ConflictError("inventory_valuation_rule_unavailable")
    }

    let opening = 0
    let closing = 0
    let acquired = 0
    let cost = 0n

    for (const entry of entries) {
      if (entry.kind === "transfer" || entry.effective_on > period.ends_on) {
        continue
      }

      closing += entry.quantity

      if (entry.effective_on < period.starts_on) {
        opening += entry.quantity

        continue
      }

      if (entry.kind !== "receipt") {
        continue
      }

      if (entry.unit_cost_yen === null) {
        return new ConflictError("inventory_valuation_cost_missing")
      }

      acquired += entry.quantity
      cost += BigInt(entry.unit_cost_yen) * BigInt(entry.quantity)
    }

    if (opening < 0 || closing < 0) {
      return new ConflictError("inventory_valuation_negative")
    }

    if (opening > 0 && period.opening_amount_yen === null) {
      return new ConflictError("inventory_valuation_opening_required")
    }

    const total = opening + acquired
    const amount = BigInt(opening > 0 ? (period.opening_amount_yen ?? 0) : 0) + cost

    if (total === 0) {
      if (closing !== 0) {
        return new ConflictError("inventory_valuation_cost_missing")
      }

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
      amount_yen: InventoryValuationCalculator.toNumber(
        InventoryValuationCalculator.share(amount, closing, total),
      ),
      unit_cost: { amount_yen: InventoryValuationCalculator.toNumber(amount), quantity: total },
    }
  }
}
