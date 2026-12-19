import type { TaxRatio } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

/**
 * 明細の課税区分。標準税率、軽減税率（飲食料品、定期購読の新聞）、非課税、不課税、免税（輸出など）。
 * どの区分にあたるかは導入先が判断し、基盤は区分から税率を選ぶだけにする。
 */
export const TAX_CATEGORIES = [
  "standard",
  "reduced_food",
  "reduced_newspaper",
  "exempt",
  "out_of_scope",
  "zero_rated",
] as const
export type TaxCategory = (typeof TAX_CATEGORIES)[number]
export type TaxableCategory = "standard" | "reduced_food" | "reduced_newspaper"

/** 税率と、そのうちの国税の割合。地方消費税は差。 */
export type TaxRate = Readonly<{ rate: TaxRatio; national: TaxRatio; reduced: boolean }>

/** 飲食料品の1%の期間に8%のまま残す経過措置。日付は「この日より前」の境界。 */
export type TaxTransitionalRule = Readonly<{
  /** 2027年1月1日（指定日）より前に結んだ定期供給の契約で、施行日より前に代金を受け取った部分。 */
  subscription: Readonly<{ concluded_before: string; received_before: string }>
  /** 指定日より前に販売条件を示した通信販売で、施行日より前に申込みを受けたもの。 */
  mail_order: Readonly<{ presented_before: string; applied_before: string }>
  category: TaxableCategory
  rate: TaxRate
}>

/**
 * 取引の日付で選ぶ税率の版。`id` は施行日。`ends_on` は最後に当てる日で、null は終わりの定めが
 * 無いことを表す。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
export type TaxRateVersion = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  rates: Readonly<Record<TaxableCategory, TaxRate>>
  transitional: TaxTransitionalRule | null
  basis: string
  sources: readonly string[]
  reviewed: string
}>

const ratio = (numerator: number, denominator: number): TaxRatio => ({ numerator, denominator })
const standard: TaxRate = { rate: ratio(10, 100), national: ratio(78, 1000), reduced: false }
const reduced: TaxRate = { rate: ratio(8, 100), national: ratio(624, 10000), reduced: true }
const lowered: TaxRate = { rate: ratio(1, 100), national: ratio(78, 10000), reduced: true }
const law = "https://laws.e-gov.go.jp/law/363AC0000000108"
const lowering = "https://laws.e-gov.go.jp/law/508AC0000000102"
const loweringQa =
  "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/0026008-127_qa.pdf"

/** 施行日の古い順。最初の版より前と、最後の版の終わりより後の取引日は税率を選べないので拒否する。 */
export const TAX_RATE_VERSIONS: readonly TaxRateVersion[] = [
  {
    id: "2019-10-01",
    starts_on: "2019-10-01",
    ends_on: "2027-03-31",
    rates: { standard, reduced_food: reduced, reduced_newspaper: reduced },
    transitional: null,
    basis: "消費税法29条と別表第一（軽減の対象の飲食料品と新聞）、地方税法72条の83",
    sources: [law],
    reviewed: "2026-12-19",
  },
  {
    id: "2027-04-01",
    starts_on: "2027-04-01",
    ends_on: "2029-03-31",
    rates: { standard, reduced_food: lowered, reduced_newspaper: reduced },
    transitional: {
      subscription: { concluded_before: "2027-01-01", received_before: "2027-04-01" },
      mail_order: { presented_before: "2027-01-01", applied_before: "2027-04-01" },
      category: "reduced_food",
      rate: reduced,
    },
    basis: "消費税・支援金法（令和8年法律第102号）。飲食料品を1%、定期購読の新聞は8%のまま",
    sources: [lowering, loweringQa],
    reviewed: "2026-12-19",
  },
  {
    id: "2029-04-01",
    starts_on: "2029-04-01",
    ends_on: null,
    rates: { standard, reduced_food: reduced, reduced_newspaper: reduced },
    transitional: null,
    basis: "消費税・支援金法の引下げの期間の終わり。8%へ戻るときの経過措置は無い",
    sources: [lowering, loweringQa],
    reviewed: "2026-12-19",
  },
]
