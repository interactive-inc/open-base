import type { NoticeItem } from "@open-base/core/commerce/purchase/lib/ordering/ordering-input-rules"

type Threshold = Readonly<{
  large_capital_yen: number
  small_capital_yen: number
  employees: number
}>

/**
 * 発注日で選ぶ規則の版。`version` は施行日。取適法の基準は、製造・修理・特定運送・プログラムの作成・
 * 運送や倉庫保管や情報処理の役務（`production`）と、それ以外の情報成果物と役務（`other`）で分かれる。
 */
export type PurchaseRuleVersion = Readonly<{
  version: string
  /** 受領した日を1日目として数える支払期日の上限。 */
  payment_days: number
  subcontract: Readonly<{ production: Threshold; other: Threshold }>
  /** 委託側の規模を問わず、委託に支払期日の上限を当てるか（独占禁止法の支払告示）。 */
  payment_limit_for_all_outsourcing: boolean
  /** 取適法かフリーランス法の対象の発注で、値か未定の理由が要る明示事項。 */
  required_items: readonly NoticeItem[]
}>

export class PurchaseRules {
  private constructor() {}

  private static readonly production = {
    large_capital_yen: 300_000_000,
    small_capital_yen: 10_000_000,
    employees: 300,
  } as const
  private static readonly other = {
    large_capital_yen: 50_000_000,
    small_capital_yen: 10_000_000,
    employees: 100,
  } as const
  private static readonly items = [
    "delivery_due_on",
    "delivery_place",
    "inspection_due_on",
    "payment_due_on",
    "payment_method",
  ] as const

  /** 施行日の古い順。最初の版より前の発注日は規則を選べないので拒否する。 */
  static readonly PURCHASE_RULE_VERSIONS: readonly PurchaseRuleVersion[] = [
    {
      version: "2026-01-01",
      payment_days: 60,
      subcontract: { production: PurchaseRules.production, other: PurchaseRules.other },
      payment_limit_for_all_outsourcing: false,
      required_items: PurchaseRules.items,
    },
    {
      version: "2027-04-01",
      payment_days: 60,
      subcontract: { production: PurchaseRules.production, other: PurchaseRules.other },
      payment_limit_for_all_outsourcing: true,
      required_items: PurchaseRules.items,
    },
  ]
}
