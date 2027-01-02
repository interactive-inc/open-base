import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"

type Props = Readonly<{
  version: string
  subcontract_act: boolean
  freelance_act: boolean
  payment_limit_days: number | null
  required_items: (
    | "delivery_due_on"
    | "delivery_place"
    | "inspection_due_on"
    | "payment_due_on"
    | "payment_method"
  )[]
}>

const schema = z.strictObject({
  version: z.iso.date(),
  subcontract_act: z.boolean(),
  freelance_act: z.boolean(),
  payment_limit_days: z.number().int().positive().nullable(),
  required_items: z.array(
    z.enum([
      "delivery_due_on",
      "delivery_place",
      "inspection_due_on",
      "payment_due_on",
      "payment_method",
    ]),
  ),
})

/** 値の分からない条件。申告が無くて判定できないときは null。 */
type Known = boolean | null

type Threshold = Readonly<{
  large_capital_yen: number
  small_capital_yen: number
  employees: number
}>

/** 発注の時点で当てた規則。版と判定の結果を版に残し、後から根拠を辿れるようにする。 */
export class PurchaseRuleValue {
  /** 製造、修理、特定運送、プログラムの作成、運送や倉庫保管や情報処理の役務に当てる取適法の基準。 */
  private static readonly PRODUCTION: Threshold = {
    large_capital_yen: 300_000_000,
    small_capital_yen: 10_000_000,
    employees: 300,
  }

  /** それ以外の情報成果物と役務に当てる取適法の基準。 */
  private static readonly OTHER: Threshold = {
    large_capital_yen: 50_000_000,
    small_capital_yen: 10_000_000,
    employees: 100,
  }

  /** 取適法かフリーランス法の対象の発注で、値か未定の理由が要る明示事項。 */
  private static readonly REQUIRED_ITEMS: Props["required_items"] = [
    "delivery_due_on",
    "delivery_place",
    "inspection_due_on",
    "payment_due_on",
    "payment_method",
  ]

  /**
   * 発注日で選ぶ規則の版。`version` は施行日で、古い順に並べる。最初の版より前の発注日は規則を選べないので拒否する。
   * `payment_days` は受領した日を1日目として数える支払期日の上限。`limits_all_outsourcing` は、委託側の規模を問わず
   * 委託に支払期日の上限を当てるか（独占禁止法の支払告示）。
   */
  private static readonly VERSIONS = [
    { version: "2026-01-01", payment_days: 60, limits_all_outsourcing: false },
    { version: "2027-04-01", payment_days: 60, limits_all_outsourcing: true },
  ]

  readonly version
  readonly subcontract_act
  readonly freelance_act
  readonly payment_limit_days
  readonly required_items

  constructor(props: Props) {
    const value = schema.parse(props)

    this.version = value.version
    this.subcontract_act = value.subcontract_act
    this.freelance_act = value.freelance_act
    this.payment_limit_days = value.payment_limit_days
    this.required_items = value.required_items
    Object.freeze(this)
  }

  /**
   * 発注日の規則の版で、取適法とフリーランス法の対象かを判定する。申告の無い値があって判定できない
   * ときは対象として扱う。物品の購入は委託ではないので、どちらの対象にもしない。発注していないか、発注日に当てる
   * 版が無ければ null。
   */
  static determine(purchase: PurchaseChangeValue) {
    const notice = purchase.notice

    if (notice === null) {
      return null
    }

    const version = PurchaseRuleValue.VERSIONS.findLast((rule) => rule.version <= notice.ordered_on)

    if (!version) {
      return null
    }

    const outsourcing = purchase.kind !== "goods"
    const subcontract = outsourcing && PurchaseRuleValue.meetsThreshold(purchase) !== false
    const parties = purchase.scale.freelance

    // 旧形式は、発注者に従業員がいなくても複数の役員がいる可能性を除外できない。
    const freelance =
      outsourcing &&
      (parties
        ? !parties.supplier.uses_employees && parties.supplier.officers <= 1
        : (purchase.scale.supplier_employees ?? 0) === 0)

    const freelanceDue =
      freelance && (!parties || parties.self.uses_employees || parties.self.officers >= 2)

    const limited = subcontract || freelanceDue || (outsourcing && version.limits_all_outsourcing)

    return new PurchaseRuleValue({
      version: version.version,
      subcontract_act: subcontract,
      freelance_act: freelance,
      payment_limit_days: limited ? version.payment_days : null,
      required_items:
        subcontract || freelance
          ? PurchaseRuleValue.REQUIRED_ITEMS.filter(
              (item) => notice.inspects || item !== "inspection_due_on",
            )
          : [],
    })
  }

  /** 最初に受領した日から数えた支払期日の上限。やり直しの後の受領でも最初の受領日を使う。 */
  paymentLimitOn(purchase: PurchaseChangeValue) {
    const first = purchase.receipts[0]?.received_on

    return first ? this.limitFrom(first) : null
  }

  /** 明示事項がそろい、支払期日が上限の中にあるかを確かめる。 */
  check(purchase: PurchaseChangeValue) {
    const notice = purchase.notice

    if (notice === null) {
      return null
    }

    const pending = new Set(notice.pending.map((entry) => entry.item))

    if (this.required_items.some((item) => notice[item] === null && !pending.has(item))) {
      return new ConflictError("purchase_notice_incomplete")
    }

    if (notice.payment_due_on === null) {
      return null
    }

    const limit =
      this.paymentLimitOn(purchase) ??
      (notice.delivery_due_on === null ? null : this.limitFrom(notice.delivery_due_on))

    return limit !== null && notice.payment_due_on > limit
      ? new ConflictError("purchase_payment_due_exceeds_limit")
      : null
  }

  /** 受領した日を1日目として数えた支払期日の上限。上限の無い購買では null。日付は UTC の暦日として扱う。 */
  private limitFrom(receivedOn: string) {
    if (this.payment_limit_days === null) {
      return null
    }

    return new Date(
      Date.parse(`${receivedOn}T00:00:00Z`) + (this.payment_limit_days - 1) * 86400000,
    )
      .toISOString()
      .slice(0, 10)
  }

  /** 資本金か従業員数が取適法の基準に当たるか。申告の無い値があって決まらなければ null。 */
  private static meetsThreshold(purchase: PurchaseChangeValue): Known {
    const threshold =
      purchase.kind === "information" || purchase.kind === "service"
        ? PurchaseRuleValue.OTHER
        : PurchaseRuleValue.PRODUCTION

    const large = threshold.large_capital_yen
    const small = threshold.small_capital_yen

    return PurchaseRuleValue.any(
      PurchaseRuleValue.all(
        PurchaseRuleValue.above(purchase.scale.self_capital_yen, large),
        PurchaseRuleValue.within(purchase.scale.supplier_capital_yen, large),
      ),
      PurchaseRuleValue.all(
        PurchaseRuleValue.above(purchase.scale.self_capital_yen, small),
        PurchaseRuleValue.within(purchase.scale.self_capital_yen, large),
        PurchaseRuleValue.within(purchase.scale.supplier_capital_yen, small),
      ),
      PurchaseRuleValue.all(
        PurchaseRuleValue.above(purchase.scale.self_employees, threshold.employees),
        PurchaseRuleValue.within(purchase.scale.supplier_employees, threshold.employees),
      ),
    )
  }

  private static above(value: number | null, limit: number): Known {
    return value === null ? null : value > limit
  }

  private static within(value: number | null, limit: number): Known {
    return value === null ? null : value <= limit
  }

  private static all(...values: Known[]): Known {
    return values.includes(false) ? false : values.includes(null) ? null : true
  }

  private static any(...values: Known[]): Known {
    return values.includes(true) ? true : values.includes(null) ? null : false
  }
}
