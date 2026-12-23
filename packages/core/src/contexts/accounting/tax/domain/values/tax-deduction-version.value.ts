import { TaxRatioValue } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

type Props = Readonly<{
  /** 施行日。 */
  id: string
  starts_on: string
  /** 最後に当てる日。null は終わりの定めが無いことを表す。 */
  ends_on: string | null
  unregistered_ratio: TaxRatioValue
  basis: string
  sources: readonly string[]
  reviewed: string
}>

/**
 * 取引の日付で選ぶ、適格請求書の発行者でない相手（免税事業者など）からの仕入を控除できる割合の版。
 * 公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
export class TaxDeductionVersionValue {
  private static readonly law = "https://laws.e-gov.go.jp/law/363AC0000000108"
  private static readonly review =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice-review/index.htm"
  private static readonly qa =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/qa_invoice_mokuji.htm"
  private static readonly reform = "平成28年改正法附則52条、53条（令和8年度改正後）"

  /** 施行日の古い順。最初の版より前の取引日は割合を選べないので拒否する。 */
  static readonly all = [
    new TaxDeductionVersionValue({
      id: "2019-10-01",
      starts_on: "2019-10-01",
      ends_on: "2023-09-30",
      unregistered_ratio: new TaxRatioValue({ numerator: 100, denominator: 100 }),
      basis: "区分記載請求書等保存方式。登録の有無で控除を分けない",
      sources: [TaxDeductionVersionValue.law],
      reviewed: "2026-12-19",
    }),
    new TaxDeductionVersionValue({
      id: "2023-10-01",
      starts_on: "2023-10-01",
      ends_on: "2026-09-30",
      unregistered_ratio: new TaxRatioValue({ numerator: 80, denominator: 100 }),
      basis: "平成28年改正法附則52条",
      sources: [TaxDeductionVersionValue.qa],
      reviewed: "2026-12-19",
    }),
    new TaxDeductionVersionValue({
      id: "2026-10-01",
      starts_on: "2026-10-01",
      ends_on: "2028-09-30",
      unregistered_ratio: new TaxRatioValue({ numerator: 70, denominator: 100 }),
      basis: TaxDeductionVersionValue.reform,
      sources: [TaxDeductionVersionValue.review],
      reviewed: "2026-12-19",
    }),
    new TaxDeductionVersionValue({
      id: "2028-10-01",
      starts_on: "2028-10-01",
      ends_on: "2030-09-30",
      unregistered_ratio: new TaxRatioValue({ numerator: 50, denominator: 100 }),
      basis: TaxDeductionVersionValue.reform,
      sources: [TaxDeductionVersionValue.review],
      reviewed: "2026-12-19",
    }),
    new TaxDeductionVersionValue({
      id: "2030-10-01",
      starts_on: "2030-10-01",
      ends_on: "2031-09-30",
      unregistered_ratio: new TaxRatioValue({ numerator: 30, denominator: 100 }),
      basis: TaxDeductionVersionValue.reform,
      sources: [TaxDeductionVersionValue.review],
      reviewed: "2026-12-19",
    }),
    new TaxDeductionVersionValue({
      id: "2031-10-01",
      starts_on: "2031-10-01",
      ends_on: null,
      unregistered_ratio: new TaxRatioValue({ numerator: 0, denominator: 100 }),
      basis: "経過措置の終わり。適格請求書の無い仕入は控除しない（消費税法30条7項）",
      sources: [TaxDeductionVersionValue.review],
      reviewed: "2026-12-19",
    }),
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly unregistered_ratio
  readonly basis
  readonly sources
  readonly reviewed

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.unregistered_ratio = props.unregistered_ratio
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    Object.freeze(this)
  }

  /** 取引の日付を含む版。版の無い日付はnullで、呼び出し側は計算を止める。 */
  static on(date: string) {
    return (
      TaxDeductionVersionValue.all.find(
        (version) =>
          version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }
}
