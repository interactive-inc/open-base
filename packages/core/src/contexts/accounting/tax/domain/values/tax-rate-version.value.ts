import { TaxRateValue } from "@open-base/core/accounting/tax/domain/values/tax-rate.value"
import { TaxRatioValue } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"
import { TaxCategoryValue } from "@open-base/core/accounting/tax/domain/values/tax-category.value"

type TaxableCategory = NonNullable<TaxCategoryValue["taxable"]>

/** 明細が申告する経過措置の取引と、その判定に使った日付。 */
type TransitionalClaim =
  | Readonly<{ type: "subscription"; concluded_on: string; received_on: string }>
  | Readonly<{
      type: "mail_order"
      prepared_on?: string
      preparation_evidence?: string
      presented_on: string
      presentation_evidence?: string
      applied_on: string
    }>

type Props = Readonly<{
  /** 施行日。 */
  id: string
  starts_on: string
  /** 最後に当てる日。null は終わりの定めが無いことを表す。 */
  ends_on: string | null
  rates: Readonly<Record<TaxableCategory, TaxRateValue>>
  /** 飲食料品の1%の期間に8%のまま残す経過措置。日付は「この日より前」の境界。 */
  transitional: Readonly<{
    /** 2027年1月1日（指定日）より前に結んだ定期供給の契約で、施行日より前に代金を受け取った部分。 */
    subscription: Readonly<{ concluded_before: string; received_before: string }>
    /** 指定日より前に販売条件を示すか提示の準備を終えた通信販売で、施行日より前に申込みを受けたもの。 */
    mail_order: Readonly<{ presented_before: string; applied_before: string }>
    category: TaxableCategory
    rate: TaxRateValue
  }> | null
  basis: string
  sources: readonly string[]
  reviewed: string
}>

/**
 * 取引の日付で選ぶ税率の版。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
export class TaxRateVersionValue {
  private static readonly ratio = (numerator: number, denominator: number) =>
    new TaxRatioValue({ numerator, denominator })

  private static readonly standard = new TaxRateValue({
    rate: TaxRateVersionValue.ratio(10, 100),
    national: TaxRateVersionValue.ratio(78, 1000),
    reduced: false,
  })

  private static readonly reduced = new TaxRateValue({
    rate: TaxRateVersionValue.ratio(8, 100),
    national: TaxRateVersionValue.ratio(624, 10000),
    reduced: true,
  })

  private static readonly lowered = new TaxRateValue({
    rate: TaxRateVersionValue.ratio(1, 100),
    national: TaxRateVersionValue.ratio(78, 10000),
    reduced: true,
  })

  private static readonly law = "https://laws.e-gov.go.jp/law/363AC0000000108"
  private static readonly lowering = "https://laws.e-gov.go.jp/law/508AC0000000102"
  private static readonly loweringQa =
    "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/0026008-127_qa.pdf"

  /** 施行日の古い順。最初の版より前と、最後の版の終わりより後の取引日は税率を選べないので拒否する。 */
  static readonly all = [
    new TaxRateVersionValue({
      id: "2019-10-01",
      starts_on: "2019-10-01",
      ends_on: "2027-03-31",
      rates: {
        standard: TaxRateVersionValue.standard,
        reduced_food: TaxRateVersionValue.reduced,
        reduced_newspaper: TaxRateVersionValue.reduced,
      },
      transitional: null,
      basis: "消費税法29条と別表第一（軽減の対象の飲食料品と新聞）、地方税法72条の83",
      sources: [TaxRateVersionValue.law],
      reviewed: "2026-12-19",
    }),
    new TaxRateVersionValue({
      id: "2027-04-01",
      starts_on: "2027-04-01",
      ends_on: "2029-03-31",
      rates: {
        standard: TaxRateVersionValue.standard,
        reduced_food: TaxRateVersionValue.lowered,
        reduced_newspaper: TaxRateVersionValue.reduced,
      },
      transitional: {
        subscription: { concluded_before: "2027-01-01", received_before: "2027-04-01" },
        mail_order: { presented_before: "2027-01-01", applied_before: "2027-04-01" },
        category: "reduced_food",
        rate: TaxRateVersionValue.reduced,
      },
      basis: "消費税・支援金法（令和8年法律第102号）。飲食料品を1%、定期購読の新聞は8%のまま",
      sources: [TaxRateVersionValue.lowering, TaxRateVersionValue.loweringQa],
      reviewed: "2026-12-19",
    }),
    new TaxRateVersionValue({
      id: "2029-04-01",
      starts_on: "2029-04-01",
      ends_on: null,
      rates: {
        standard: TaxRateVersionValue.standard,
        reduced_food: TaxRateVersionValue.reduced,
        reduced_newspaper: TaxRateVersionValue.reduced,
      },
      transitional: null,
      basis: "消費税・支援金法の引下げの期間の終わり。8%へ戻るときの経過措置は無い",
      sources: [TaxRateVersionValue.lowering, TaxRateVersionValue.loweringQa],
      reviewed: "2026-12-19",
    }),
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly rates
  readonly transitional
  readonly basis
  readonly sources
  readonly reviewed

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.rates = props.rates
    this.transitional = props.transitional
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    Object.freeze(this)
  }

  /** 取引の日付を含む版。版の無い日付はnullで、呼び出し側は計算を止める。 */
  static on(date: string) {
    return (
      TaxRateVersionValue.all.find(
        (version) =>
          version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }

  /** 区分の税率。非課税、不課税、免税は税率を持たないので null。 */
  rateOf(category: TaxCategoryValue) {
    return category.taxable === null ? null : this.rates[category.taxable]
  }

  /** 経過措置の税率。この版に経過措置が無いか、区分か判定の日付が要件に合わなければ null。 */
  transitionalRateOf(category: TaxCategoryValue, claim: TransitionalClaim) {
    if (
      !this.transitional ||
      this.transitional.category !== category.name ||
      !this.qualifies(claim)
    ) {
      return null
    }

    return this.transitional.rate
  }

  private qualifies(claim: TransitionalClaim) {
    if (!this.transitional) {
      return false
    }

    if (claim.type === "subscription") {
      return (
        claim.concluded_on < this.transitional.subscription.concluded_before &&
        claim.received_on < this.transitional.subscription.received_before
      )
    }

    return (
      (!claim.preparation_evidence || claim.prepared_on !== undefined) &&
      (claim.prepared_on ?? claim.presented_on) < this.transitional.mail_order.presented_before &&
      (!claim.prepared_on || claim.prepared_on <= claim.presented_on) &&
      claim.presented_on <= claim.applied_on &&
      claim.applied_on < this.transitional.mail_order.applied_before
    )
  }
}
