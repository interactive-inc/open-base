import { ConflictError } from "@open-base/core/lib/errors"
import {
  type PurchaseRuleVersion,
  PurchaseRules,
} from "@open-base/core/commerce/purchase/lib/purchase.rule"
import type {
  NoticeItem,
  OrderingFacts,
} from "@open-base/core/commerce/purchase/lib/ordering-input-rules"

/** 発注の時点で当てた規則。版と判定の結果を版に残し、後から根拠を辿れるようにする。 */
export type PurchaseRule = Readonly<{
  version: string
  subcontract_act: boolean
  freelance_act: boolean
  payment_limit_days: number | null
  required_items: readonly NoticeItem[]
}>

type Known = boolean | null

export class PurchaseConditions {
  private constructor() {}

  /** 暦日を日数だけずらす。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
  static shiftDate(date: string, days: number) {
    return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
  }

  static selectRuleVersion(orderedOn: string): PurchaseRuleVersion | null {
    return (
      PurchaseRules.PURCHASE_RULE_VERSIONS.findLast((rule) => rule.version <= orderedOn) ?? null
    )
  }
  private static readonly above = (value: number | null, limit: number): Known =>
    value === null ? null : value > limit
  private static readonly within = (value: number | null, limit: number): Known =>
    value === null ? null : value <= limit
  private static readonly all = (...values: Known[]): Known =>
    values.includes(false) ? false : values.includes(null) ? null : true
  private static readonly any = (...values: Known[]): Known =>
    values.includes(true) ? true : values.includes(null) ? null : false

  /**
   * 発注日の規則の版で、取適法とフリーランス法の対象かを判定する。申告の無い値があって判定できない
   * ときは対象として扱う。物品の購入は委託ではないので、どちらの対象にもしない。
   */
  static determinePurchaseRule(purchase: OrderingFacts): PurchaseRule | null {
    const notice = purchase.notice

    if (notice === null) {
      return null
    }

    const version = PurchaseConditions.selectRuleVersion(notice.ordered_on)

    if (!version) {
      return null
    }

    const outsourcing = purchase.kind !== "goods"

    const threshold =
      purchase.kind === "information" || purchase.kind === "service"
        ? version.subcontract.other
        : version.subcontract.production

    const large = threshold.large_capital_yen
    const small = threshold.small_capital_yen

    const subcontract =
      outsourcing &&
      PurchaseConditions.any(
        PurchaseConditions.all(
          PurchaseConditions.above(purchase.scale.self_capital_yen, large),
          PurchaseConditions.within(purchase.scale.supplier_capital_yen, large),
        ),
        PurchaseConditions.all(
          PurchaseConditions.above(purchase.scale.self_capital_yen, small),
          PurchaseConditions.within(purchase.scale.self_capital_yen, large),
          PurchaseConditions.within(purchase.scale.supplier_capital_yen, small),
        ),
        PurchaseConditions.all(
          PurchaseConditions.above(purchase.scale.self_employees, threshold.employees),
          PurchaseConditions.within(purchase.scale.supplier_employees, threshold.employees),
        ),
      ) !== false

    const freelance = outsourcing && (purchase.scale.supplier_employees ?? 0) === 0

    const freelanceDue =
      freelance && (purchase.scale.self_employees === null || purchase.scale.self_employees > 0)

    const limited =
      subcontract || freelanceDue || (outsourcing && version.payment_limit_for_all_outsourcing)

    return {
      version: version.version,
      subcontract_act: subcontract,
      freelance_act: freelance,
      payment_limit_days: limited ? version.payment_days : null,
      required_items:
        subcontract || freelance
          ? version.required_items.filter((item) => notice.inspects || item !== "inspection_due_on")
          : [],
    }
  }

  /** 最初に受領した日から数えた支払期日の上限。やり直しの後の受領でも最初の受領日を使う。 */
  static paymentLimitOn(purchase: OrderingFacts, rule: PurchaseRule | null) {
    const first = purchase.receipts[0]?.received_on

    return rule?.payment_limit_days && first
      ? PurchaseConditions.shiftDate(first, rule.payment_limit_days - 1)
      : null
  }

  /** 判定した規則で、明示事項がそろい、支払期日が上限の中にあるかを確かめる。 */
  static checkPurchaseRule(
    purchase: OrderingFacts,
    rule: PurchaseRule | null,
  ): ConflictError | null {
    const notice = purchase.notice

    if (notice === null) {
      return null
    }

    if (rule === null) {
      return new ConflictError("purchase_rule_unavailable")
    }

    const pending = new Set(notice.pending.map((entry) => entry.item))

    if (rule.required_items.some((item) => notice[item] === null && !pending.has(item))) {
      return new ConflictError("purchase_notice_incomplete")
    }

    const days = rule.payment_limit_days
    const due = notice.payment_due_on

    if (days === null || due === null) {
      return null
    }

    const limit =
      PurchaseConditions.paymentLimitOn(purchase, rule) ??
      (notice.delivery_due_on === null
        ? null
        : PurchaseConditions.shiftDate(notice.delivery_due_on, days - 1))

    return limit !== null && due > limit
      ? new ConflictError("purchase_payment_due_exceeds_limit")
      : null
  }
}
