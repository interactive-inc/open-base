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

/**
 * 一度に損金にする少額の資産と、3年で均等に損金にする一括償却資産の取得価額の上限（未満）。
 * `excludes_non_core_lending` が true の版は、貸付け（主要な事業として行われるものを除く。）の用に供した
 * 資産を外す。主要な事業として行われる貸付けにあたるかは導入先が判断する。
 */
export type SmallAssetRuleVersion = RuleVersion &
  Readonly<{
    immediate_below_yen: number
    lump_sum_below_yen: number
    excludes_non_core_lending: boolean
  }>

/**
 * 中小企業者等の少額減価償却資産の特例。取得価額が少額の資産の上限以上で `below_yen` 未満の資産を、
 * 事業年度ごとに `annual_cap_yen` まで一度に損金にできる。事業年度が1年未満なら上限を月割りにする。
 * 中小企業者等にあたるか、特例を使うかは導入先が判断する。
 */
export type SmeSmallAssetRuleVersion = RuleVersion &
  Readonly<{ below_yen: number; annual_cap_yen: number; excludes_non_core_lending: boolean }>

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

export class FixedAssetRules {
  private constructor() {}

  private static readonly order = "https://laws.e-gov.go.jp/law/340CO0000000097"
  private static readonly special = "https://laws.e-gov.go.jp/law/332AC0000000026"
  private static readonly specialOrder = "https://laws.e-gov.go.jp/law/332CO0000000043"
  private static readonly life = "https://laws.e-gov.go.jp/law/340M50000040015"
  private static readonly smallAnswer =
    "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5403.htm"
  private static readonly smeAnswer =
    "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5408.htm"
  private static readonly methodAnswer =
    "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5410.htm"
  private static readonly reform2026 =
    "https://www.nta.go.jp/publication/pamph/hojin/kaisei_gaiyo2026/pdf/G.pdf"

  static readonly SMALL_ASSET_RULE_VERSIONS: readonly SmallAssetRuleVersion[] = [
    {
      id: "1998-04-01",
      starts_on: "1998-04-01",
      ends_on: "2022-03-31",
      immediate_below_yen: 100000,
      lump_sum_below_yen: 200000,
      excludes_non_core_lending: false,
      basis:
        "法人税法施行令133条（10万円未満）と133条の2（20万円未満の一括償却資産）。終わりの日は令和4年政令137号附則9条で、施行日（2022年4月1日）前の取得は従前の例による。始まりの日は平成10年政令105号附則1条（1998年4月1日施行）によるが、同附則2条は新しい規定を施行日以後に開始する事業年度から当て、取得日で選ぶこの版と合わない。この改正で133条が変わったことはe-Govの本文で確かめられない",
      sources: [FixedAssetRules.order, FixedAssetRules.smallAnswer],
      reviewed: "2026-12-20",
      confirmed: false,
    },
    {
      id: "2022-04-01",
      starts_on: "2022-04-01",
      ends_on: null,
      immediate_below_yen: 100000,
      lump_sum_below_yen: 200000,
      excludes_non_core_lending: true,
      basis:
        "法人税法施行令133条1項と133条の2第1項。貸付け（主要な事業として行われるものを除く。）の用に供したものを除く。令和4年政令137号附則1条（2022年4月1日施行）と9条（施行日以後の取得に適用）",
      sources: [FixedAssetRules.order, FixedAssetRules.smallAnswer],
      reviewed: "2026-12-20",
      confirmed: true,
    },
  ]

  static readonly SME_SMALL_ASSET_RULE_VERSIONS: readonly SmeSmallAssetRuleVersion[] = [
    {
      id: "2006-04-01",
      starts_on: "2006-04-01",
      ends_on: "2022-03-31",
      below_yen: 300000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: false,
      basis:
        "租税特別措置法67条の5。2006年4月1日以後の取得から、取得価額30万円未満、事業年度ごとに合計300万円まで",
      sources: [FixedAssetRules.special, FixedAssetRules.smeAnswer],
      reviewed: "2026-12-20",
      confirmed: true,
    },
    {
      id: "2022-04-01",
      starts_on: "2022-04-01",
      ends_on: "2026-03-31",
      below_yen: 300000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: true,
      basis:
        "租税特別措置法67条の5と同法施行令39条の28第2項。貸付け（主要な事業として行われるものを除く。）の用に供した資産を除く。令和4年法律4号附則1条（2022年4月1日施行）と48条（新しい67条の5第1項を施行日以後の取得に適用し、施行日前の取得は従前の例による）、令和4年政令148号附則1条（2022年4月1日施行）",
      sources: [FixedAssetRules.special, FixedAssetRules.specialOrder, FixedAssetRules.smeAnswer],
      reviewed: "2026-12-20",
      confirmed: true,
    },
    {
      id: "2026-04-01",
      starts_on: "2026-04-01",
      ends_on: "2029-03-31",
      below_yen: 400000,
      annual_cap_yen: 3000000,
      excludes_non_core_lending: true,
      basis:
        "租税特別措置法67条の5（令和8年法律12号）。2029年3月31日までの取得で取得価額40万円未満、事業年度ごとに合計300万円まで。同法附則1条（2026年4月1日施行）と65条（施行日以後の取得に適用）。同法施行令39条の28第2項は貸付け（主要な事業として行われるものを除く。）の用に供した資産を除く",
      sources: [
        FixedAssetRules.special,
        FixedAssetRules.specialOrder,
        FixedAssetRules.smeAnswer,
        FixedAssetRules.reform2026,
      ],
      reviewed: "2026-12-20",
      confirmed: true,
    },
  ]

  static readonly DEPRECIATION_RULE_VERSIONS: readonly DepreciationRuleVersion[] = [
    {
      id: "2007-04-01",
      starts_on: "2007-04-01",
      ends_on: null,
      method: "straight_line",
      residual_yen: 1,
      declining: {},
      basis:
        "法人税法施行令48条の2。償却率は耐用年数の逆数を小数第3位未満で切り上げた値で、省令の別表第八の2年から100年と一致する。備忘価額1円",
      sources: [FixedAssetRules.order, FixedAssetRules.life, FixedAssetRules.methodAnswer],
      reviewed: "2026-12-20",
      confirmed: true,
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
        21: { rate: 95, revised: 100, guarantee: 3335 },
        22: { rate: 91, revised: 100, guarantee: 3182 },
        23: { rate: 87, revised: 91, guarantee: 3052 },
        24: { rate: 83, revised: 84, guarantee: 2969 },
        25: { rate: 80, revised: 84, guarantee: 2841 },
        26: { rate: 77, revised: 84, guarantee: 2716 },
        27: { rate: 74, revised: 77, guarantee: 2624 },
        28: { rate: 71, revised: 72, guarantee: 2568 },
        29: { rate: 69, revised: 72, guarantee: 2463 },
        30: { rate: 67, revised: 72, guarantee: 2366 },
        31: { rate: 65, revised: 67, guarantee: 2286 },
        32: { rate: 63, revised: 67, guarantee: 2216 },
        33: { rate: 61, revised: 63, guarantee: 2161 },
        34: { rate: 59, revised: 63, guarantee: 2097 },
        35: { rate: 57, revised: 59, guarantee: 2051 },
        36: { rate: 56, revised: 59, guarantee: 1974 },
        37: { rate: 54, revised: 56, guarantee: 1950 },
        38: { rate: 53, revised: 56, guarantee: 1882 },
        39: { rate: 51, revised: 53, guarantee: 1860 },
        40: { rate: 50, revised: 53, guarantee: 1791 },
        41: { rate: 49, revised: 50, guarantee: 1741 },
        42: { rate: 48, revised: 50, guarantee: 1694 },
        43: { rate: 47, revised: 48, guarantee: 1664 },
        44: { rate: 45, revised: 46, guarantee: 1664 },
        45: { rate: 44, revised: 46, guarantee: 1634 },
        46: { rate: 43, revised: 44, guarantee: 1601 },
        47: { rate: 43, revised: 44, guarantee: 1532 },
        48: { rate: 42, revised: 44, guarantee: 1499 },
        49: { rate: 41, revised: 42, guarantee: 1475 },
        50: { rate: 40, revised: 42, guarantee: 1440 },
        51: { rate: 39, revised: 40, guarantee: 1422 },
        52: { rate: 38, revised: 39, guarantee: 1422 },
        53: { rate: 38, revised: 39, guarantee: 1370 },
        54: { rate: 37, revised: 38, guarantee: 1370 },
        55: { rate: 36, revised: 38, guarantee: 1337 },
        56: { rate: 36, revised: 38, guarantee: 1288 },
        57: { rate: 35, revised: 36, guarantee: 1281 },
        58: { rate: 34, revised: 35, guarantee: 1281 },
        59: { rate: 34, revised: 35, guarantee: 1240 },
        60: { rate: 33, revised: 34, guarantee: 1240 },
        61: { rate: 33, revised: 34, guarantee: 1201 },
        62: { rate: 32, revised: 33, guarantee: 1201 },
        63: { rate: 32, revised: 33, guarantee: 1165 },
        64: { rate: 31, revised: 32, guarantee: 1165 },
        65: { rate: 31, revised: 32, guarantee: 1130 },
        66: { rate: 30, revised: 31, guarantee: 1130 },
        67: { rate: 30, revised: 31, guarantee: 1097 },
        68: { rate: 29, revised: 30, guarantee: 1097 },
        69: { rate: 29, revised: 30, guarantee: 1065 },
        70: { rate: 29, revised: 30, guarantee: 1034 },
        71: { rate: 28, revised: 29, guarantee: 1034 },
        72: { rate: 28, revised: 29, guarantee: 1006 },
        73: { rate: 27, revised: 27, guarantee: 1063 },
        74: { rate: 27, revised: 27, guarantee: 1035 },
        75: { rate: 27, revised: 27, guarantee: 1007 },
        76: { rate: 26, revised: 27, guarantee: 980 },
        77: { rate: 26, revised: 27, guarantee: 954 },
        78: { rate: 26, revised: 27, guarantee: 929 },
        79: { rate: 25, revised: 26, guarantee: 929 },
        80: { rate: 25, revised: 26, guarantee: 907 },
        81: { rate: 25, revised: 26, guarantee: 884 },
        82: { rate: 24, revised: 24, guarantee: 929 },
        83: { rate: 24, revised: 24, guarantee: 907 },
        84: { rate: 24, revised: 24, guarantee: 885 },
        85: { rate: 24, revised: 24, guarantee: 864 },
        86: { rate: 23, revised: 23, guarantee: 885 },
        87: { rate: 23, revised: 23, guarantee: 864 },
        88: { rate: 23, revised: 23, guarantee: 844 },
        89: { rate: 22, revised: 22, guarantee: 863 },
        90: { rate: 22, revised: 22, guarantee: 844 },
        91: { rate: 22, revised: 22, guarantee: 825 },
        92: { rate: 22, revised: 22, guarantee: 807 },
        93: { rate: 22, revised: 22, guarantee: 790 },
        94: { rate: 21, revised: 21, guarantee: 807 },
        95: { rate: 21, revised: 21, guarantee: 790 },
        96: { rate: 21, revised: 21, guarantee: 773 },
        97: { rate: 21, revised: 21, guarantee: 757 },
        98: { rate: 20, revised: 20, guarantee: 773 },
        99: { rate: 20, revised: 20, guarantee: 757 },
        100: { rate: 20, revised: 20, guarantee: 742 },
      },
      basis:
        "法人税法施行令48条の2と減価償却資産の耐用年数等に関する省令別表第十（200%定率法）。耐用年数2年から100年",
      sources: [FixedAssetRules.order, FixedAssetRules.life, FixedAssetRules.methodAnswer],
      reviewed: "2026-12-20",
      confirmed: true,
    },
  ]

  /** 取得日に当たる版。最初の版より前と、最後の版の終わりより後は null。 */
  static ruleVersionOn<V extends RuleVersion>(versions: readonly V[], date: string) {
    return (
      versions.find(
        (version) =>
          version.starts_on <= date && (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }
}
