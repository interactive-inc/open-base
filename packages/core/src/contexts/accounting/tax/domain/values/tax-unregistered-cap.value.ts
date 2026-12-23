type Props = Readonly<{
  id: string
  periods_from: string
  cap_inclusive_minor: number
  basis: string
  sources: readonly string[]
  reviewed: string
}>

/**
 * 課税期間の初日で選ぶ、一つの相手からの仕入に経過措置の割合を当てられる上限（税込）の版。
 * 上限を超えた部分には割合を当てない。`periods_from` 以後に始まる課税期間に当てる。
 */
export class TaxUnregisteredCapValue {
  private static readonly review =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice-review/index.htm"
  private static readonly qa =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/qa_invoice_mokuji.htm"

  /** 課税期間の初日の古い順。最初の版より前に始まる課税期間には上限が無い。 */
  static readonly all = [
    new TaxUnregisteredCapValue({
      id: "2024-10-01",
      periods_from: "2024-10-01",
      cap_inclusive_minor: 1_000_000_000,
      basis: "令和6年度改正。一つの相手からの仕入が年10億円を超えた部分",
      sources: [TaxUnregisteredCapValue.qa],
      reviewed: "2026-12-19",
    }),
    new TaxUnregisteredCapValue({
      id: "2026-10-01",
      periods_from: "2026-10-01",
      cap_inclusive_minor: 100_000_000,
      basis: "令和8年度改正。一つの相手からの仕入が年1億円を超えた部分",
      sources: [TaxUnregisteredCapValue.review],
      reviewed: "2026-12-19",
    }),
  ]

  readonly id
  readonly periods_from
  readonly cap_inclusive_minor
  readonly basis
  readonly sources
  readonly reviewed

  private constructor(props: Props) {
    this.id = props.id
    this.periods_from = props.periods_from
    this.cap_inclusive_minor = props.cap_inclusive_minor
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    Object.freeze(this)
  }

  /** 課税期間の初日で選ぶ版。最初の版より前に始まる課税期間はnullで、上限を当てない。 */
  static forPeriod(startsOn: string) {
    return (
      TaxUnregisteredCapValue.all.findLast((version) => version.periods_from <= startsOn) ?? null
    )
  }

  /** 仕入の額を上限の中と外に分ける。既に上限を超えていれば全額が外になる。 */
  split(amount: number, prior: number) {
    const within = Math.min(amount, Math.max(0, this.cap_inclusive_minor - prior))

    return { within, over: amount - within }
  }
}
