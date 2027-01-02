import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryValue } from "@open-base/core/inventory/inventory/domain/values/inventory-entry.value"
import { InventoryValuationRuleValue } from "@open-base/core/inventory/inventory/domain/values/inventory-valuation-rule.value"

type Props = Readonly<{ entries: readonly InventoryEntryValue[] }>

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
  /** 期間に出庫した数量と、同じ方法で求めた原価。調整で減らした分は数えない。 */
  issued: Readonly<{ quantity: number; amount_yen: number }>
}>

/** 増減の台帳。読んだ範囲の増減から、ある日の在庫の数、負の在庫、品目の評価を求める。 */
export class InventoryLedgerValue {
  readonly entries

  constructor(props: Props) {
    this.entries = props.entries
    Object.freeze(this)
  }

  /** ある日の終わりの、品目と置き場ごとの在庫の数。0の組も返す。 */
  onHandOn(date: string, scope: "item" | "trace" = "item"): Map<string, number> {
    const balances = new Map<string, number>()

    for (const entry of this.entries) {
      if (entry.effective_on > date) {
        continue
      }

      const key = scope === "trace" ? entry.traceKey : entry.balanceKey

      balances.set(key, (balances.get(key) ?? 0) + entry.quantity)
    }

    return balances
  }

  /**
   * 品目と置き場の組のどれかで、増減のある日の終わりの在庫の数が負になるか。一日の中の順序は問わず、日の終わりの数で
   * 確かめる。`keys` を渡すとその組だけを確かめる。
   */
  hasNegativeBalance(keys?: ReadonlySet<string>) {
    const byKey = new Map<string, Map<string, number>>()

    for (const entry of this.entries) {
      if (keys && !keys.has(entry.balanceKey)) {
        continue
      }

      const days = byKey.get(entry.balanceKey) ?? new Map<string, number>()

      days.set(entry.effective_on, (days.get(entry.effective_on) ?? 0) + entry.quantity)
      byKey.set(entry.balanceKey, days)
    }

    for (const days of byKey.values()) {
      let balance = 0

      for (const day of [...days.keys()].toSorted()) {
        balance += days.get(day) ?? 0

        if (balance < 0) {
          return true
        }
      }
    }

    return false
  }

  /** 同じ置き場の他のロット・個体・番号なしの残数と相殺しない。 */
  traceConflict(changes: readonly InventoryEntryValue[]) {
    const affected = new Set(changes.map((entry) => entry.balanceKey))

    const tracked = new Set(
      this.entries
        .filter(
          (entry) => affected.has(entry.balanceKey) && (entry.lot_number || entry.serial_number),
        )
        .map((entry) => entry.balanceKey),
    )

    if (!tracked.size) {
      return null
    }

    const lots = new Map<string, string | null>()
    const serials = new Map<string, string>()
    const balances = new Map<string, number>()
    const days = new Map<string, Map<string, number>>()

    for (const entry of this.entries) {
      if (!tracked.has(entry.balanceKey)) {
        continue
      }

      if (entry.lot_number) {
        const lot = JSON.stringify([entry.item_id, entry.lot_number])

        if (lots.has(lot) && lots.get(lot) !== entry.expires_on) {
          return new ConflictError("inventory_lot_expiry_mismatch")
        }

        lots.set(lot, entry.expires_on)
      }

      if (entry.serial_number) {
        const serial = JSON.stringify([entry.item_id, entry.serial_number])
        const identity = JSON.stringify([entry.lot_number, entry.expires_on])

        if (serials.has(serial) && serials.get(serial) !== identity) {
          return new ConflictError("inventory_serial_mismatch")
        }

        serials.set(serial, identity)
      }

      const key = entry.traceKey
      const day = days.get(entry.effective_on) ?? new Map<string, number>()

      day.set(key, (day.get(key) ?? 0) + entry.quantity)
      days.set(entry.effective_on, day)
    }

    for (const date of [...days.keys()].toSorted()) {
      for (const change of days.get(date) ?? []) {
        const next = (balances.get(change[0]) ?? 0) + change[1]

        if (next < 0 && date >= changes[0]!.effective_on) {
          return new ConflictError("inventory_trace_negative")
        }

        balances.set(change[0], next)
      }
    }

    return null
  }

  /** 増減を有効日の順に並べる。同じ有効日では記録した順、同じ記録では入出庫と行の順。 */
  private get ordered() {
    return this.entries.toSorted(
      (left, right) =>
        left.effective_on.localeCompare(right.effective_on) ||
        left.recorded_at.localeCompare(right.recorded_at) ||
        left.movement_id.localeCompare(right.movement_id) ||
        left.line_index - right.line_index ||
        left.quantity - right.quantity,
    )
  }

  /** 払い出す金額。持つ金額を数量の比で分け、円未満を切り捨てる。端数は残る在庫の金額に残る。 */
  private static share(amount: bigint, part: number, whole: number) {
    return (amount * BigInt(part)) / BigInt(whole)
  }

  /**
   * 移動平均法。ある日の終わりまでの増減を有効日と記録した順に当てる。入庫のたびに、そのときの在庫と入庫の数量と金額
   * から単価を改定する。出庫と減らす調整は、その時の単価で金額を減らし、増やす調整はその時の単価で金額を足す。単価の
   * 分からない入庫と、在庫が無いときの増やす調整は評価できない。在庫の合計が負になる時点があれば評価できない。出庫の原価は
   * `from` から後の出庫だけを数え、渡さなければ最初から数える。
   */
  valueByMovingAverage(
    asOf: string,
    from: string | null = null,
  ): InventoryValuation | ConflictError {
    const rule = InventoryValuationRuleValue.on(asOf)

    if (!rule?.methods.includes("moving_average")) {
      return new ConflictError("inventory_valuation_rule_unavailable")
    }

    let quantity = 0
    let amount = 0n
    let issuedQuantity = 0
    let issuedAmount = 0n

    for (const entry of this.ordered) {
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

        amount += InventoryLedgerValue.share(amount, entry.quantity, quantity)
        quantity += entry.quantity
      } else {
        const out = -entry.quantity

        if (out > quantity) {
          return new ConflictError("inventory_valuation_negative")
        }

        const cost = out === quantity ? amount : InventoryLedgerValue.share(amount, out, quantity)

        amount -= cost
        quantity -= out

        if (entry.kind === "issue" && (from === null || entry.effective_on >= from)) {
          issuedQuantity += out
          issuedAmount += cost
        }
      }
    }

    return {
      method: "moving_average",
      rule_version: rule.id,
      rule_confirmed: rule.confirmed,
      quantity,
      amount_yen: Number(amount),
      unit_cost: quantity === 0 ? null : { amount_yen: Number(amount), quantity },
      issued: { quantity: issuedQuantity, amount_yen: Number(issuedAmount) },
    }
  }

  /**
   * 総平均法。期首の在庫の数量と金額、期中の入庫の数量と金額を足し、総数量で割った単価で期末の在庫を評価する。期首の
   * 数量は期首の前日の終わりの在庫で、期首の金額は前の期の評価として呼び出し側が渡す。期首に在庫があるのに金額が無いか、
   * 期中に単価の分からない入庫があれば評価できない。期中の増やす調整は取得に数えず、期末の数量に入る。
   */
  valueByTotalAverage(
    period: Readonly<{ starts_on: string; ends_on: string; opening_amount_yen: number | null }>,
  ): InventoryValuation | ConflictError {
    const rule = InventoryValuationRuleValue.on(period.ends_on)

    if (!rule?.methods.includes("total_average")) {
      return new ConflictError("inventory_valuation_rule_unavailable")
    }

    let opening = 0
    let closing = 0
    let acquired = 0
    let cost = 0n
    let issued = 0

    for (const entry of this.entries) {
      if (entry.kind === "transfer" || entry.effective_on > period.ends_on) {
        continue
      }

      closing += entry.quantity

      if (entry.effective_on < period.starts_on) {
        opening += entry.quantity

        continue
      }

      if (entry.kind === "issue") {
        issued -= entry.quantity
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
        issued: { quantity: 0, amount_yen: 0 },
      }
    }

    return {
      method: "total_average",
      rule_version: rule.id,
      rule_confirmed: rule.confirmed,
      quantity: closing,
      amount_yen: Number(InventoryLedgerValue.share(amount, closing, total)),
      unit_cost: { amount_yen: Number(amount), quantity: total },
      issued: {
        quantity: issued,
        amount_yen: Number(InventoryLedgerValue.share(amount, issued, total)),
      },
    }
  }
}
