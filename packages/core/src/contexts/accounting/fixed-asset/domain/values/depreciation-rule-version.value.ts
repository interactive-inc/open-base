/** 率は千分率（0.400は400）、保証率は十万分率（0.10800は10800）。改定償却率と保証率の無い耐用年数は null。 */
type Rates = Readonly<{ rate: number; revised: number | null; guarantee: number | null }>

type Props = Readonly<{
  /** 施行日。 */
  id: string
  starts_on: string
  /** 最後に当てる取得日。null は終わりの定めが無いことを表す。 */
  ends_on: string | null
  method: "straight_line" | "declining_balance"
  /** 備忘価額。最後の年度に帳簿価額をこの額まで残す。 */
  residual_yen: number
  /** 200%定率法の耐用年数ごとの率。定額法の率は耐用年数から導くので空。 */
  declining: Readonly<Record<number, Rates>>
  basis: string
  sources: readonly string[]
  reviewed: string
  /** false なら、値か日付を条文で確かめていない。 */
  confirmed: boolean
}>

/**
 * 取得日で選ぶ、耐用年数で償却する方法の版。公開した版の値は変えず、改正は新しい版を足して前の版の
 * `ends_on` を決める。
 */
export class DepreciationRuleVersionValue {
  private static readonly order = "https://laws.e-gov.go.jp/law/340CO0000000097"
  private static readonly life = "https://laws.e-gov.go.jp/law/340M50000040015"
  private static readonly answer = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5410.htm"

  /** 方法ごとに施行日の古い順。 */
  static readonly all = [
    new DepreciationRuleVersionValue({
      id: "2007-04-01",
      starts_on: "2007-04-01",
      ends_on: null,
      method: "straight_line",
      residual_yen: 1,
      declining: {},
      basis:
        "法人税法施行令48条の2。償却率は耐用年数の逆数を小数第3位未満で切り上げた値で、省令の別表第八の2年から100年と一致する。備忘価額1円",
      sources: [
        DepreciationRuleVersionValue.order,
        DepreciationRuleVersionValue.life,
        DepreciationRuleVersionValue.answer,
      ],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
    new DepreciationRuleVersionValue({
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
      sources: [
        DepreciationRuleVersionValue.order,
        DepreciationRuleVersionValue.life,
        DepreciationRuleVersionValue.answer,
      ],
      reviewed: "2026-12-20",
      confirmed: true,
    }),
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly method
  readonly residual_yen
  readonly declining
  readonly basis
  readonly sources
  readonly reviewed
  readonly confirmed

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.method = props.method
    this.residual_yen = props.residual_yen
    this.declining = props.declining
    this.basis = props.basis
    this.sources = props.sources
    this.reviewed = props.reviewed
    this.confirmed = props.confirmed
    Object.freeze(this)
  }

  /** 方法と取得日に当たる版。最初の版より前は null。 */
  static on(method: Props["method"], date: string) {
    return (
      DepreciationRuleVersionValue.all.find(
        (version) =>
          version.method === method &&
          version.starts_on <= date &&
          (version.ends_on === null || date <= version.ends_on),
      ) ?? null
    )
  }

  /**
   * 耐用年数の率。定額法は耐用年数の逆数を小数第3位未満で切り上げ、200%定率法は表の率を使う。
   * 表に無い耐用年数は null。
   */
  ratesFor(years: number): Rates | null {
    return this.method === "straight_line"
      ? { rate: Math.floor((1000 + years - 1) / years), revised: null, guarantee: null }
      : (this.declining[years] ?? null)
  }
}
