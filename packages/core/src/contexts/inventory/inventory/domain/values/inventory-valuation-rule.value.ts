type Method = "moving_average" | "total_average"

type Props = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  methods: readonly Method[]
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

/**
 * 評価の方法の規則の版。`id` は当てる最初の日。`ends_on` は最後に当てる日で、null は終わりの定めが無いことを表す。
 * 公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。`confirmed` が false の版は、値か日付を
 * 条文で確かめていない。
 *
 * 法人税法施行令28条1項1号の総平均法（`total_average`）と移動平均法（`moving_average`）だけを計算する。
 * どの方法を選び届け出るかは導入先が決め、品目の版に有効日とともに記録する。
 */
export class InventoryValuationRuleValue {
  private static readonly VERSIONS: readonly Props[] = [
    {
      id: "1965-04-01",
      starts_on: "1965-04-01",
      ends_on: null,
      methods: ["moving_average", "total_average"],
      rounding: "floor",
      basis:
        "法人税法施行令28条1項1号ハ（総平均法）とニ（移動平均法）。種類、品質、型の同じ棚卸資産ごとに、総平均法は期首の取得価額の総額と期中の取得価額の総額の合計を総数量で割った単価、移動平均法は取得の都度に改定した単価で評価する。2017年4月1日の版と現行の条文は同文。施行令の制定時の附則1条と2条は、1965年4月1日に施行し、その日以後に終了する事業年度から適用するとする。1965年から2017年までの28条の条文は読めていない",
      sources: ["https://laws.e-gov.go.jp/law/340CO0000000097"],
      reviewed: "2027-01-02",
      confirmed: false,
    },
  ]

  readonly id
  readonly methods
  readonly confirmed

  constructor(props: Props) {
    this.id = props.id
    this.methods = props.methods
    this.confirmed = props.confirmed
    Object.freeze(this)
  }

  /** ある日に当てる版。当てる版が無ければ null。 */
  static on(date: string) {
    const version = InventoryValuationRuleValue.VERSIONS.findLast(
      (candidate) =>
        candidate.starts_on <= date && (candidate.ends_on === null || date <= candidate.ends_on),
    )

    return version ? new InventoryValuationRuleValue(version) : null
  }
}
