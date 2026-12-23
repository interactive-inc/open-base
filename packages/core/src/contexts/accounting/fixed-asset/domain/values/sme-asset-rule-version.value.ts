type Props = Readonly<{
  /** 施行日。 */
  id: string
  starts_on: string
  /** 最後に当てる取得日。過ぎて次の版が無ければ、特例での登録を止める。 */
  ends_on: string
  below_yen: number
  annual_cap_yen: number
  /** 貸付け（主要な事業として行われるものを除く。）の用に供した資産を外すか。あたるかは導入先が判断する。 */
  excludes_non_core_lending: boolean
  basis: string
  sources: readonly string[]
  reviewed: string
  /** false なら、値か日付を条文で確かめていない。 */
  confirmed: boolean
}>

/**
 * 取得日で選ぶ、中小企業者等の少額減価償却資産の特例の版。取得価額が少額の資産の上限以上で `below_yen` 未満の
 * 資産を、事業年度ごとに `annual_cap_yen` まで一度に損金にできる。中小企業者等にあたるか、特例を使うかは
 * 導入先が判断する。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
export class SmeAssetRuleVersionValue {
  private static readonly special = "https://laws.e-gov.go.jp/law/332AC0000000026"
  private static readonly specialOrder = "https://laws.e-gov.go.jp/law/332CO0000000043"
  private static readonly answer = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5408.htm"
  private static readonly reform2026 =
    "https://www.nta.go.jp/publication/pamph/hojin/kaisei_gaiyo2026/pdf/G.pdf"

  /** 施行日の古い順。 */
  static readonly all = [
    new SmeAssetRuleVersionValue({
      id: "2006-04-01",
      starts_on: "2006-04-01",
      ends_on: "2022-03-31",
      below_yen: 300000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: false,
      basis:
        "租税特別措置法67条の5。2006年4月1日以後の取得から、取得価額30万円未満、事業年度ごとに合計300万円まで",
      sources: [SmeAssetRuleVersionValue.special, SmeAssetRuleVersionValue.answer],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
    new SmeAssetRuleVersionValue({
      id: "2022-04-01",
      starts_on: "2022-04-01",
      ends_on: "2026-03-31",
      below_yen: 300000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: true,
      basis:
        "租税特別措置法67条の5と同法施行令39条の28第2項。貸付け（主要な事業として行われるものを除く。）の用に供した資産を除く。令和4年法律4号附則1条（2022年4月1日施行）と48条（新しい67条の5第1項を施行日以後の取得に適用し、施行日前の取得は従前の例による）、令和4年政令148号附則1条（2022年4月1日施行）",
      sources: [
        SmeAssetRuleVersionValue.special,
        SmeAssetRuleVersionValue.specialOrder,
        SmeAssetRuleVersionValue.answer,
      ],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
    new SmeAssetRuleVersionValue({
      id: "2026-04-01",
      starts_on: "2026-04-01",
      ends_on: "2029-03-31",
      below_yen: 400000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: true,
      basis:
        "租税特別措置法67条の5（令和8年法律12号）。2029年3月31日までの取得で取得価額40万円未満、事業年度ごとに合計300万円まで。同法附則1条（2026年4月1日施行）と65条（施行日以後の取得に適用）。同法施行令39条の28第2項は貸付け（主要な事業として行われるものを除く。）の用に供した資産を除く",
      sources: [
        SmeAssetRuleVersionValue.special,
        SmeAssetRuleVersionValue.specialOrder,
        SmeAssetRuleVersionValue.answer,
        SmeAssetRuleVersionValue.reform2026,
      ],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly below_yen
  readonly annual_cap_yen
  readonly excludes_non_core_lending
  readonly basis
  readonly sources
  readonly reviewed
  readonly confirmed

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.below_yen = props.below_yen
    this.annual_cap_yen = props.annual_cap_yen
    this.excludes_non_core_lending = props.excludes_non_core_lending
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    this.confirmed = props.confirmed
    Object.freeze(this)
  }

  /** 取得日に当たる版。最初の版より前と、期限より後は null。 */
  static on(date: string) {
    return (
      SmeAssetRuleVersionValue.all.find(
        (version) => version.starts_on <= date && date <= version.ends_on,
      ) ?? null
    )
  }
}
