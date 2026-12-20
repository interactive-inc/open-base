/**
 * 取得日で選ぶ規則の版。`id` は施行日。`ends_on` は最後に当てる取得日で、null は終わりの定めが無いことを表す。
 * 公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。終わりを過ぎても次の版が
 * 無ければ、その処理の区分での登録を止める。`confirmed` が false の版は、値か日付を条文で確かめていない。
 */
type RuleVersion = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  basis: string
  sources: readonly string[]
  reviewed: string
  confirmed: boolean
}>

/** 一度に損金にする少額の資産と、3年で均等に損金にする一括償却資産の取得価額の上限（未満）。 */
export type SmallAssetRuleVersion = RuleVersion &
  Readonly<{ immediate_below_yen: number; lump_sum_below_yen: number }>

/**
 * 中小企業者等の少額減価償却資産の特例。取得価額が少額の資産の上限以上で `below_yen` 未満の資産を、
 * 事業年度ごとに `annual_cap_yen` まで一度に損金にできる。事業年度が1年未満なら上限を月割りにする。
 * 中小企業者等にあたるか、特例を使うかは導入先が判断する。
 */
export type SmeSmallAssetRuleVersion = RuleVersion &
  Readonly<{ below_yen: number; annual_cap_yen: number }>

/**
 * 200%定率法の耐用年数ごとの率。率は千分率（0.400は400）、保証率は十万分率（0.10800は10800）。
 * 改定償却率と保証率の無い耐用年数（2年）は null。
 */
export type DecliningRate = Readonly<{
  rate: number
  revised: number | null
  guarantee: number | null
}>

/** 償却の方法の版。定額法の償却率は耐用年数から導き、200%定率法は表の率を使う。 */
export type DepreciationRuleVersion = RuleVersion &
  Readonly<{
    method: "straight_line" | "declining_balance"
    /** 備忘価額。最後の年度に帳簿価額をこの額まで残す。 */
    residual_yen: number
    /** 200%定率法の率。定額法では空。 */
    declining: Readonly<Record<number, DecliningRate>>
  }>

const order = "https://laws.e-gov.go.jp/law/340CO0000000097"
const special = "https://laws.e-gov.go.jp/law/332AC0000000026"
const life = "https://laws.e-gov.go.jp/law/340M50000040015"
const smallAnswer = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5403.htm"
const smeAnswer = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5408.htm"
const reform2026 = "https://www.nta.go.jp/publication/pamph/hojin/kaisei_gaiyo2026/pdf/G.pdf"

export const SMALL_ASSET_RULE_VERSIONS: readonly SmallAssetRuleVersion[] = [
  {
    id: "1998-04-01",
    starts_on: "1998-04-01",
    ends_on: null,
    immediate_below_yen: 100000,
    lump_sum_below_yen: 200000,
    basis: "法人税法施行令133条（10万円未満）と133条の2（20万円未満の一括償却資産）",
    sources: [order, smallAnswer],
    reviewed: "2026-12-20",
    confirmed: false,
  },
]

export const SME_SMALL_ASSET_RULE_VERSIONS: readonly SmeSmallAssetRuleVersion[] = [
  {
    id: "2006-04-01",
    starts_on: "2006-04-01",
    ends_on: "2026-03-31",
    below_yen: 300000,
    annual_cap_yen: 3000000,
    basis: "租税特別措置法67条の5。取得価額30万円未満、事業年度ごとに合計300万円まで",
    sources: [special, smeAnswer],
    reviewed: "2026-12-20",
    confirmed: false,
  },
  {
    id: "2026-04-01",
    starts_on: "2026-04-01",
    ends_on: "2029-03-31",
    below_yen: 400000,
    annual_cap_yen: 3000000,
    basis:
      "租税特別措置法67条の5（令和8年度改正）。取得価額40万円未満、事業年度ごとに合計300万円まで",
    sources: [special, smeAnswer, reform2026],
    reviewed: "2026-12-20",
    confirmed: true,
  },
]

export const DEPRECIATION_RULE_VERSIONS: readonly DepreciationRuleVersion[] = [
  {
    id: "2007-04-01",
    starts_on: "2007-04-01",
    ends_on: null,
    method: "straight_line",
    residual_yen: 1,
    declining: {},
    basis:
      "法人税法施行令48条の2。償却率は耐用年数の逆数を小数第3位未満で切り上げた値、備忘価額1円",
    sources: [order, life],
    reviewed: "2026-12-20",
    confirmed: false,
  },
  {
    id: "2012-04-01",
    starts_on: "2012-04-01",
    ends_on: null,
    method: "declining_balance",
    residual_yen: 1,
    declining: {
      2: { rate: 1000, revised: null, guarantee: null },
      3: { rate: 667, revised: 1000, guarantee: 11089 },
      4: { rate: 500, revised: 1000, guarantee: 12499 },
      5: { rate: 400, revised: 500, guarantee: 10800 },
      6: { rate: 333, revised: 334, guarantee: 9911 },
      7: { rate: 286, revised: 334, guarantee: 8680 },
      8: { rate: 250, revised: 334, guarantee: 7909 },
      9: { rate: 222, revised: 250, guarantee: 7126 },
      10: { rate: 200, revised: 250, guarantee: 6552 },
      11: { rate: 182, revised: 200, guarantee: 5992 },
      12: { rate: 167, revised: 200, guarantee: 5566 },
      13: { rate: 154, revised: 167, guarantee: 5180 },
      14: { rate: 143, revised: 167, guarantee: 4854 },
      15: { rate: 133, revised: 143, guarantee: 4565 },
      16: { rate: 125, revised: 143, guarantee: 4294 },
      17: { rate: 118, revised: 125, guarantee: 4038 },
      18: { rate: 111, revised: 112, guarantee: 3884 },
      19: { rate: 105, revised: 112, guarantee: 3693 },
      20: { rate: 100, revised: 112, guarantee: 3486 },
    },
    basis:
      "法人税法施行令48条の2と減価償却資産の耐用年数等に関する省令別表第十（200%定率法）。耐用年数2年から20年",
    sources: [order, life],
    reviewed: "2026-12-20",
    confirmed: false,
  },
]

/** 取得日に当たる版。最初の版より前と、最後の版の終わりより後は null。 */
export function ruleVersionOn<V extends RuleVersion>(versions: readonly V[], date: string) {
  return (
    versions.find(
      (version) =>
        version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
    ) ?? null
  )
}
