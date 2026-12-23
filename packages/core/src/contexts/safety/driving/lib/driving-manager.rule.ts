/**
 * 安全運転管理者と副安全運転管理者の選任が要る台数と、届出の期限の規則の版。基盤は台数を数えず、選任が要るかを判定せず、
 * 選任を求めない。導入先が自分の使用の本拠ごとに確かめるための値として持つ。`starts_on` は施行日で、記録していなければ
 * null（要確認）。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
type DrivingManagerRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  /** 乗車定員がこの人数以上の自動車は、この台数以上で安全運転管理者を選任する。 */
  large_passenger_capacity: number
  large_passenger_threshold: number
  /** その他の自動車は、この台数以上で安全運転管理者を選任する。 */
  other_threshold: number
  /** 大型自動二輪車と普通自動二輪車は一台をこの台数として数える。 */
  motorcycle_weight: number
  /** この台数以上で副安全運転管理者を選任し、この台数を超えるごとに一人を加える。 */
  deputy_threshold: number
  deputy_step: number
  /** 選任と解任の届出は、選任か解任の日からこの日数以内。 */
  notice_within_days: number
}>

export class DrivingManagerRule {
  private constructor() {}

  /**
   * 道路交通法74条の3第1項、第4項、第5項と施行規則9条の8、9条の11。乗車定員11人以上の自動車は1台、その他は5台以上で
   * 安全運転管理者を、20台以上で副安全運転管理者を選任し、40台以上では20台を超えるごとに一人を加える。二輪の自動車は
   * 0.5台として数える。選任と解任は15日以内に公安委員会に届け出る。
   */
  static readonly DRIVING_MANAGER_RULE_VERSIONS: readonly DrivingManagerRuleVersion[] = [
    {
      id: "2026-12-20",
      starts_on: null,
      ends_on: null,
      sources: [
        "https://laws.e-gov.go.jp/law/335AC0000000105 第74条の3",
        "https://laws.e-gov.go.jp/law/335M50000002060 第9条の8、第9条の11",
      ],
      reviewed: "2026-12-20",
      large_passenger_capacity: 11,
      large_passenger_threshold: 1,
      other_threshold: 5,
      motorcycle_weight: 0.5,
      deputy_threshold: 20,
      deputy_step: 20,
      notice_within_days: 15,
    },
  ]

  /** その日に当てる版。無ければ null。 */
  static drivingManagerRuleOn(day: string) {
    return (
      DrivingManagerRule.DRIVING_MANAGER_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= day) &&
          (version.ends_on === null || day <= version.ends_on),
      ) ?? null
    )
  }

  /**
   * 選任か解任の届出の期限の日の目安。その日を数えず、日数を足した日にする。当てる規則が無ければ null。届け出たかと
   * 期限を過ぎたかは判定しない。
   */
  static drivingManagerNoticeDueOn(day: string) {
    const days = DrivingManagerRule.drivingManagerRuleOn(day)?.notice_within_days ?? null

    if (days === null) {
      return null
    }

    const value = new Date(`${day}T00:00:00Z`)

    value.setUTCDate(value.getUTCDate() + days)

    return value.toISOString().slice(0, 10)
  }
}
