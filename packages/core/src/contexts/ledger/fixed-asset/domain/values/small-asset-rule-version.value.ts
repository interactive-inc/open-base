type Props = Readonly<{
  /** 施行日。 */
  id: string
  starts_on: string
  /** 最後に当てる取得日。null は終わりの定めが無いことを表す。 */
  ends_on: string | null
  immediate_below_yen: number
  lump_sum_below_yen: number
  /** 貸付け（主要な事業として行われるものを除く。）の用に供した資産を外すか。あたるかは導入先が判断する。 */
  excludes_non_core_lending: boolean
  basis: string
  sources: readonly string[]
  reviewed: string
  /** false なら、値か日付を、条文か公的な一次資料で確かめていない。 */
  confirmed: boolean
}>

/**
 * 取得日で選ぶ、一度に損金にする少額の資産と、3年で均等に損金にする一括償却資産の取得価額の上限（未満）の版。
 * 公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
export class SmallAssetRuleVersionValue {
  private static readonly order = "https://laws.e-gov.go.jp/law/340CO0000000097"
  private static readonly answer = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5403.htm"

  /** 施行日の古い順。 */
  static readonly all = [
    new SmallAssetRuleVersionValue({
      id: "1998-04-01",
      starts_on: "1998-04-01",
      ends_on: "2022-03-31",
      immediate_below_yen: 100000,
      lump_sum_below_yen: 200000,
      excludes_non_core_lending: false,
      basis:
        "法人税法施行令133条（10万円未満）と133条の2（20万円未満の一括償却資産）。終わりの日は令和4年政令137号附則9条で、施行日（2022年4月1日）前の取得は従前の例による。始まりは平成10年政令105号附則1条・2条で、1998年4月1日以後に開始する事業年度から適用。10万円未満への引下げと20万円未満の一括償却は平成10年度税制改正の要綱（1998年1月9日閣議決定）で、10万円未満を1998年4月からの事業年度に当てることは最高裁判所平成20年9月16日判決でも確かめた。改正政令の本文は読めていない",
      sources: [
        SmallAssetRuleVersionValue.order,
        SmallAssetRuleVersionValue.answer,
        "https://dl.ndl.go.jp/pid/3515892",
        "https://www.nta.go.jp/about/organization/ntc/soshoshiryo/kazei/2008/pdf/11032.pdf",
      ],
      reviewed: "2027-01-02",
      confirmed: true,
    }),
    new SmallAssetRuleVersionValue({
      id: "2022-04-01",
      starts_on: "2022-04-01",
      ends_on: null,
      immediate_below_yen: 100000,
      lump_sum_below_yen: 200000,
      excludes_non_core_lending: true,
      basis:
        "法人税法施行令133条1項と133条の2第1項。貸付け（主要な事業として行われるものを除く。）の用に供したものを除く。令和4年政令137号附則1条（2022年4月1日施行）と9条（施行日以後の取得に適用）",
      sources: [SmallAssetRuleVersionValue.order, SmallAssetRuleVersionValue.answer],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly immediate_below_yen
  readonly lump_sum_below_yen
  readonly excludes_non_core_lending
  readonly basis
  readonly sources
  readonly reviewed
  readonly confirmed

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.immediate_below_yen = props.immediate_below_yen
    this.lump_sum_below_yen = props.lump_sum_below_yen
    this.excludes_non_core_lending = props.excludes_non_core_lending
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    this.confirmed = props.confirmed
    Object.freeze(this)
  }

  /** 事業年度は最長12か月。旧基準で始まった可能性のある取得だけ、年度の確認を求める。 */
  static needsFiscalYear(acquiredOn: string) {
    return acquiredOn >= "1998-04-01" && acquiredOn < "1999-04-01"
  }

  /** 取得日に当たる版。最初の版より前は null。 */
  static on(date: string) {
    return (
      SmallAssetRuleVersionValue.all.find(
        (version) =>
          version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }
}
