type DrivingRetentionTarget = (typeof DrivingRetentionRule.DRIVING_RETENTION_TARGETS)[number]

/**
 * 記録を保存する期間の規則の版。`starts_on` は施行日で、記録していなければ null（要確認）。`years` が null の種類は法令に
 * 期間の定めを確かめておらず、導入先が定める。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 */
type DrivingRetentionRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  years: Readonly<Record<DrivingRetentionTarget, number | null>>
}>

export class DrivingRetentionRule {
  private constructor() {}
  /** 保存の期間を当てる記録の種類。 */
  static readonly DRIVING_RETENTION_TARGETS = [
    "alcohol_check",
    "driving_log",
    "detector_maintenance",
  ] as const

  /**
   * 道路交通法施行規則9条の10第7号。酒気帯びの有無の確認の内容を記録し、その記録を一年間保存する。運転の日誌（第8号）と
   * 検知器を常時有効に保持すること（第7号）には保存の期間の定めが無い。確認と記録の保存は令和3年内閣府令68号の第1条の
   * 改正で2022年4月1日に始まった（同府令附則）。それより前の記録には当てない。
   */
  static readonly DRIVING_RETENTION_RULE_VERSIONS: readonly DrivingRetentionRuleVersion[] = [
    {
      id: "2026-12-20",
      starts_on: "2022-04-01",
      ends_on: null,
      sources: [
        "https://laws.e-gov.go.jp/law/335M50000002060 第9条の10第7号、第8号、令和3年内閣府令第68号附則",
      ],
      reviewed: "2026-12-20",
      years: { alcohol_check: 1, driving_log: null, detector_maintenance: null },
    },
  ]

  /** その日に当てる版。無ければ null。 */
  static drivingRetentionRuleOn(day: string) {
    return (
      DrivingRetentionRule.DRIVING_RETENTION_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= day) &&
          (version.ends_on === null || day <= version.ends_on),
      ) ?? null
    )
  }

  /**
   * 記録を保存する最後の日。最後の版を記録した日に年数を足した同じ月日にし、「一年間保存」より一日長く残す側に倒す。
   * 当てる規則が無いか、期間の定めが無ければ null。
   */
  static drivingRecordRetainUntil(target: DrivingRetentionTarget, lastRecordedOn: string) {
    const years = DrivingRetentionRule.drivingRetentionRuleOn(lastRecordedOn)?.years[target] ?? null

    if (years === null) {
      return null
    }

    const value = new Date(`${lastRecordedOn}T00:00:00Z`)

    value.setUTCFullYear(value.getUTCFullYear() + years)

    return value.toISOString().slice(0, 10)
  }
}
