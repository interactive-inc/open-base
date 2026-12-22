export type InventoryValuationMethod =
  (typeof InventoryValuationRules.INVENTORY_VALUATION_METHODS)[number]

/**
 * 評価の方法の規則の版。`id` は当てる最初の日。`ends_on` は最後に当てる日で、null は終わりの定めが無いことを表す。
 * 公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。`confirmed` が false の版は、値か日付を
 * 条文で確かめていない。
 */
export type InventoryValuationRuleVersion = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  methods: readonly InventoryValuationMethod[]
  /**
   * 払い出しの金額の端数の扱い。条文は端数を定めないため、この基盤が決めた扱いで、`floor` は払い出す金額を円未満で
   * 切り捨て、端数を残る在庫の金額に残す。
   */
  rounding: "floor"
  basis: string
  sources: readonly string[]
  reviewed: string
  confirmed: boolean
}>

export class InventoryValuationRules {
  private constructor() {}
  /**
   * 評価の方法。法人税法施行令28条1項1号の総平均法（`total_average`）と移動平均法（`moving_average`）だけを計算する。
   * どの方法を選び届け出るかは導入先が決め、品目の版に有効日とともに記録する。null は評価を計算しない。
   */
  static readonly INVENTORY_VALUATION_METHODS = ["moving_average", "total_average"] as const

  private static readonly order = "https://laws.e-gov.go.jp/law/340CO0000000097"

  static readonly INVENTORY_VALUATION_RULE_VERSIONS: readonly InventoryValuationRuleVersion[] = [
    {
      id: "1965-04-01",
      starts_on: "1965-04-01",
      ends_on: null,
      methods: ["moving_average", "total_average"],
      rounding: "floor",
      basis:
        "法人税法施行令28条1項1号ハ（総平均法）とニ（移動平均法）。種類、品質、型の同じ棚卸資産ごとに、総平均法は期首の取得価額の総額と期中の取得価額の総額の合計を総数量で割った単価、移動平均法は取得の都度に改定した単価で評価する。現行の条文の内容は確かめたが、この形で施行された日は確かめていない",
      sources: [InventoryValuationRules.order],
      reviewed: "2026-12-20",
      confirmed: false,
    },
  ]

  /** ある日に当てる版。当てる版が無ければ null。 */
  static inventoryValuationRuleOn(date: string): InventoryValuationRuleVersion | null {
    return (
      InventoryValuationRules.INVENTORY_VALUATION_RULE_VERSIONS.findLast(
        (version) =>
          version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }
}
