/**
 * 議事の記録を保存する期間の規則の版。`starts_on` は施行日で、記録していなければ null（要確認）。公開した版の値は変えず、
 * 改正は新しい版を足して前の版の `ends_on` を決める。
 */
type CommitteeRetentionRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  years: number
}>

export class CommitteeRetentionRule {
  private constructor() {}

  /** 労働安全衛生規則23条4項。委員会の開催の都度、意見と講じた措置の内容、重要な議事を記録し3年間保存する。 */
  static readonly COMMITTEE_RETENTION_RULE_VERSIONS: readonly CommitteeRetentionRuleVersion[] = [
    {
      id: "2026-12-20",
      starts_on: null,
      ends_on: null,
      sources: ["https://laws.e-gov.go.jp/law/347M50002000032 第23条第4項"],
      reviewed: "2026-12-20",
      years: 3,
    },
  ]

  /** その日に当てる版。無ければ null。 */
  static committeeRetentionRuleOn(day: string) {
    return (
      CommitteeRetentionRule.COMMITTEE_RETENTION_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= day) &&
          (version.ends_on === null || day <= version.ends_on),
      ) ?? null
    )
  }

  /**
   * 議事の記録を保存する最後の日。最後の版を記録した日に年数を足した同じ月日にし、「三年間保存」より一日長く残す側に
   * 倒す。当てる規則が無ければ null。
   */
  static committeeMeetingRetainUntil(lastRecordedOn: string) {
    const years = CommitteeRetentionRule.committeeRetentionRuleOn(lastRecordedOn)?.years ?? null

    if (years === null) {
      return null
    }

    const value = new Date(`${lastRecordedOn}T00:00:00Z`)

    value.setUTCFullYear(value.getUTCFullYear() + years)

    return value.toISOString().slice(0, 10)
  }
}
