type Props = Readonly<{
  name: "standard" | "reduced_food" | "reduced_newspaper" | "exempt" | "out_of_scope" | "zero_rated"
}>

/**
 * 明細の課税区分。標準税率、軽減税率（飲食料品、定期購読の新聞）、非課税、不課税、免税（輸出など）。
 * どの区分にあたるかは導入先が判断し、基盤は区分から税率を選ぶだけにする。
 */
export class TaxCategoryValue {
  readonly name

  constructor(props: Props) {
    this.name = props.name
    Object.freeze(this)
  }

  /** 税率を選ぶ区分。非課税、不課税、免税は税率を持たないので null。 */
  get taxable() {
    return this.name === "standard" ||
      this.name === "reduced_food" ||
      this.name === "reduced_newspaper"
      ? this.name
      : null
  }

  /** 請求書で対価を合計する組の種類。課税の区分は税率で分け、ほかは区分ごとに分ける。 */
  get kind() {
    return this.name === "exempt" || this.name === "out_of_scope" || this.name === "zero_rated"
      ? this.name
      : "taxable"
  }
}
