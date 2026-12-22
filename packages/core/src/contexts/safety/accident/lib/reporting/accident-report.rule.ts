/**
 * 労働者死傷病報告の期限の規則の版。`starts_on` は施行日で、記録していなければ null（要確認）。公開した版の値は変えず、
 * 改正は新しい版を足して前の版の `ends_on` を決める。
 */
export type AccidentReportRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  /** この日数に満たない休業は四半期ごとにまとめて報告する。 */
  quarterly_below_days: number
  /** 四半期の最後の月の翌月の末日まで。 */
  quarterly_due: "end_of_next_month"
  /**
   * 報告そのものと控えの保存の期間。安衛則97条は期間を定めておらず、ほかの定めは確かめていない（要確認）。null は導入先が
   * 定める。
   */
  retention_years: number | null
}>

export class AccidentReportRule {
  private constructor() {}

  /**
   * 労働安全衛生規則97条。死亡か休業したときは遅滞なく（1項）、休業の日数が4日に満たないときは1月から3月、4月から6月、
   * 7月から9月、10月から12月の期間ごとに、最後の月の翌月末日までに（2項）報告する。どちらも電子情報処理組織を使う。
   */
  static readonly ACCIDENT_REPORT_RULE_VERSIONS: readonly AccidentReportRuleVersion[] = [
    {
      id: "2026-12-20",
      starts_on: null,
      ends_on: null,
      sources: ["https://laws.e-gov.go.jp/law/347M50002000032 第97条"],
      reviewed: "2026-12-20",
      quarterly_below_days: 4,
      quarterly_due: "end_of_next_month",
      retention_years: null,
    },
  ]

  /** その日に当てる版。無ければ null。 */
  static accidentReportRuleOn(day: string) {
    return (
      AccidentReportRule.ACCIDENT_REPORT_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= day) &&
          (version.ends_on === null || day <= version.ends_on),
      ) ?? null
    )
  }
}
