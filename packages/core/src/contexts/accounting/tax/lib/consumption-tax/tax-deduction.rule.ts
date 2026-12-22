import type { TaxRatio } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-ratio-rules"

/**
 * 取引の日付で選ぶ、適格請求書の発行者でない相手（免税事業者など）からの仕入を控除できる割合の版。
 * `id` は施行日。`ends_on` は最後に当てる日で、null は終わりの定めが無いことを表す。
 */
export type TaxDeductionVersion = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  unregistered_ratio: TaxRatio
  basis: string
  sources: readonly string[]
  reviewed: string
}>

/**
 * 課税期間の初日で選ぶ、一つの相手からの仕入に経過措置の割合を当てられる上限（税込）の版。
 * 上限を超えた部分には割合を当てない。`periods_from` 以後に始まる課税期間に当てる。
 */
export type TaxUnregisteredCapVersion = Readonly<{
  id: string
  periods_from: string
  cap_inclusive_minor: number
  basis: string
  sources: readonly string[]
  reviewed: string
}>

export class TaxDeductionRules {
  private constructor() {}

  private static readonly ratio = (numerator: number, denominator: number): TaxRatio => ({
    numerator,
    denominator,
  })
  private static readonly law = "https://laws.e-gov.go.jp/law/363AC0000000108"
  private static readonly review =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice-review/index.htm"
  private static readonly qa =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/qa_invoice_mokuji.htm"
  private static readonly reform = "平成28年改正法附則52条、53条（令和8年度改正後）"

  /** 施行日の古い順。最初の版より前の取引日は割合を選べないので拒否する。 */
  static readonly TAX_DEDUCTION_VERSIONS: readonly TaxDeductionVersion[] = [
    {
      id: "2019-10-01",
      starts_on: "2019-10-01",
      ends_on: "2023-09-30",
      unregistered_ratio: TaxDeductionRules.ratio(100, 100),
      basis: "区分記載請求書等保存方式。登録の有無で控除を分けない",
      sources: [TaxDeductionRules.law],
      reviewed: "2026-12-19",
    },
    {
      id: "2023-10-01",
      starts_on: "2023-10-01",
      ends_on: "2026-09-30",
      unregistered_ratio: TaxDeductionRules.ratio(80, 100),
      basis: "平成28年改正法附則52条",
      sources: [TaxDeductionRules.qa],
      reviewed: "2026-12-19",
    },
    {
      id: "2026-10-01",
      starts_on: "2026-10-01",
      ends_on: "2028-09-30",
      unregistered_ratio: TaxDeductionRules.ratio(70, 100),
      basis: TaxDeductionRules.reform,
      sources: [TaxDeductionRules.review],
      reviewed: "2026-12-19",
    },
    {
      id: "2028-10-01",
      starts_on: "2028-10-01",
      ends_on: "2030-09-30",
      unregistered_ratio: TaxDeductionRules.ratio(50, 100),
      basis: TaxDeductionRules.reform,
      sources: [TaxDeductionRules.review],
      reviewed: "2026-12-19",
    },
    {
      id: "2030-10-01",
      starts_on: "2030-10-01",
      ends_on: "2031-09-30",
      unregistered_ratio: TaxDeductionRules.ratio(30, 100),
      basis: TaxDeductionRules.reform,
      sources: [TaxDeductionRules.review],
      reviewed: "2026-12-19",
    },
    {
      id: "2031-10-01",
      starts_on: "2031-10-01",
      ends_on: null,
      unregistered_ratio: TaxDeductionRules.ratio(0, 100),
      basis: "経過措置の終わり。適格請求書の無い仕入は控除しない（消費税法30条7項）",
      sources: [TaxDeductionRules.review],
      reviewed: "2026-12-19",
    },
  ]

  /** 課税期間の初日の古い順。最初の版より前に始まる課税期間には上限が無い。 */
  static readonly TAX_UNREGISTERED_CAP_VERSIONS: readonly TaxUnregisteredCapVersion[] = [
    {
      id: "2024-10-01",
      periods_from: "2024-10-01",
      cap_inclusive_minor: 1_000_000_000,
      basis: "令和6年度改正。一つの相手からの仕入が年10億円を超えた部分",
      sources: [TaxDeductionRules.qa],
      reviewed: "2026-12-19",
    },
    {
      id: "2026-10-01",
      periods_from: "2026-10-01",
      cap_inclusive_minor: 100_000_000,
      basis: "令和8年度改正。一つの相手からの仕入が年1億円を超えた部分",
      sources: [TaxDeductionRules.review],
      reviewed: "2026-12-19",
    },
  ]
}
