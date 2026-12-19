import {
  PURCHASE_RULE_VERSIONS,
  type PurchaseRuleVersion,
} from "@open-base/core/commerce/purchase/domain/catalogs/purchase-rule.catalog"
import type {
  NoticeItem,
  PurchaseCommand,
} from "@open-base/core/commerce/purchase/domain/purchase-command"

/** 発注の時点で当てた規則。版と判定の結果を版に残し、後から根拠を辿れるようにする。 */
export type PurchaseRule = Readonly<{
  version: string
  subcontract_act: boolean
  freelance_act: boolean
  payment_limit_days: number | null
  required_items: readonly NoticeItem[]
}>

export type PurchaseRuleFailure =
  | "purchase_rule_unavailable"
  | "purchase_notice_incomplete"
  | "purchase_payment_due_exceeds_limit"

/** 暦日を日数だけずらす。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

export function selectRuleVersion(orderedOn: string): PurchaseRuleVersion | null {
  return PURCHASE_RULE_VERSIONS.findLast((rule) => rule.version <= orderedOn) ?? null
}

type Known = boolean | null
const above = (value: number | null, limit: number): Known =>
  value === null ? null : value > limit
const within = (value: number | null, limit: number): Known =>
  value === null ? null : value <= limit
const all = (...values: Known[]): Known =>
  values.includes(false) ? false : values.includes(null) ? null : true
const any = (...values: Known[]): Known =>
  values.includes(true) ? true : values.includes(null) ? null : false

/**
 * 発注日の規則の版で、取適法とフリーランス法の対象かを判定する。申告の無い値があって判定できない
 * ときは対象として扱う。物品の購入は委託ではないので、どちらの対象にもしない。
 */
export function determinePurchaseRule(purchase: PurchaseCommand): PurchaseRule | null {
  const { notice, scale, kind } = purchase
  if (notice === null) return null
  const version = selectRuleVersion(notice.ordered_on)
  if (!version) return null
  const outsourcing = kind !== "goods"
  const threshold =
    kind === "information" || kind === "service"
      ? version.subcontract.other
      : version.subcontract.production
  const { large_capital_yen: large, small_capital_yen: small, employees } = threshold
  const subcontract =
    outsourcing &&
    any(
      all(above(scale.self_capital_yen, large), within(scale.supplier_capital_yen, large)),
      all(
        above(scale.self_capital_yen, small),
        within(scale.self_capital_yen, large),
        within(scale.supplier_capital_yen, small),
      ),
      all(above(scale.self_employees, employees), within(scale.supplier_employees, employees)),
    ) !== false
  const freelance = outsourcing && (scale.supplier_employees ?? 0) === 0
  const freelanceDue = freelance && (scale.self_employees === null || scale.self_employees > 0)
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
export function paymentLimitOn(purchase: PurchaseCommand, rule: PurchaseRule | null) {
  const first = purchase.receipts[0]?.received_on
  return rule?.payment_limit_days && first ? shiftDate(first, rule.payment_limit_days - 1) : null
}

/** 判定した規則で、明示事項がそろい、支払期日が上限の中にあるかを確かめる。 */
export function checkPurchaseRule(
  purchase: PurchaseCommand,
  rule: PurchaseRule | null,
): PurchaseRuleFailure | null {
  const { notice } = purchase
  if (notice === null) return null
  if (rule === null) return "purchase_rule_unavailable"
  const pending = new Set(notice.pending.map((entry) => entry.item))
  if (rule.required_items.some((item) => notice[item] === null && !pending.has(item)))
    return "purchase_notice_incomplete"
  const days = rule.payment_limit_days
  const due = notice.payment_due_on
  if (days === null || due === null) return null
  const limit =
    paymentLimitOn(purchase, rule) ??
    (notice.delivery_due_on === null ? null : shiftDate(notice.delivery_due_on, days - 1))
  return limit !== null && due > limit ? "purchase_payment_due_exceeds_limit" : null
}
