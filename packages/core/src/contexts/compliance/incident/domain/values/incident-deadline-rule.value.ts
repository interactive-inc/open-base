/**
 * 報告の期限の規則の版。事態を知った日で選ぶ。`id` は施行日、`ends_on` は最後に当てる日で、null は終わりの定めが
 * 無いことを表す。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。当てる版が無い日の
 * 期限は示さない。
 */
type Props = Readonly<{
  id: string
  starts_on: string
  ends_on: string | null
  /** 条文と、条文を確かめた資料。 */
  sources: readonly string[]
  reviewed: string
  /**
   * 速報の目安。条文は「速やかに」で日数を定めず、日数は委員会の指針の目安。法令の期限ではない。知った時点から
   * `min_days` 日後から `max_days` 日後までを示す。
   */
  preliminary: Readonly<{ basis: "guidance"; min_days: number; max_days: number }>
  /**
   * 確報の期限。知った日を1日目として `days` 日目、不正の目的のおそれがある事態は `unlawful_purpose_days` 日目。
   * その日が土日か年末年始の閉庁日なら、閉庁日でない日まで後ろへ送る。
   */
  final: Readonly<{
    basis: "law"
    days: number
    unlawful_purpose_days: number
    first_day: "discovered_on"
    rolls_over: readonly ("weekend" | "year_end")[]
  }>
}>

export class IncidentDeadlineRuleValue {
  private static readonly REGULATION = "https://laws.e-gov.go.jp/law/428M60020000003"

  private static readonly GUIDELINE = "https://www.ppc.go.jp/personalinfo/legal/guidelines_tsusoku/"

  /**
   * 個人情報の保護に関する法律施行規則（平成二十八年個人情報保護委員会規則第三号）8条1項（速やかに）と2項（知った日
   * から30日以内、7条3号の事態は60日以内）。2022年4月1日の令和二年改正法の施行で報告が義務になった。2024年4月1日の
   * 改正（令和五年個人情報保護委員会規則第五号）で7条3号の対象が取得しようとしている個人情報に広がったが、期限の
   * 日数は変わらない。日数の数え方と閉庁日の扱いは委員会の指針（通則編3-5-3-3、3-5-3-4）による。
   */
  private static readonly VERSIONS: readonly Props[] = [
    {
      id: "2022-04-01",
      starts_on: "2022-04-01",
      ends_on: "2024-03-31",
      sources: [
        `${IncidentDeadlineRuleValue.REGULATION} 第8条`,
        `${IncidentDeadlineRuleValue.GUIDELINE} 3-5-3-3 3-5-3-4`,
      ],
      reviewed: "2026-12-20",
      preliminary: { basis: "guidance", min_days: 3, max_days: 5 },
      final: {
        basis: "law",
        days: 30,
        unlawful_purpose_days: 60,
        first_day: "discovered_on",
        rolls_over: ["weekend", "year_end"],
      },
    },
    {
      id: "2024-04-01",
      starts_on: "2024-04-01",
      ends_on: null,
      sources: [
        `${IncidentDeadlineRuleValue.REGULATION} 第7条第3号 第8条`,
        `${IncidentDeadlineRuleValue.GUIDELINE} 3-5-3-3 3-5-3-4`,
      ],
      reviewed: "2026-12-20",
      preliminary: { basis: "guidance", min_days: 3, max_days: 5 },
      final: {
        basis: "law",
        days: 30,
        unlawful_purpose_days: 60,
        first_day: "discovered_on",
        rolls_over: ["weekend", "year_end"],
      },
    },
  ]

  readonly id
  readonly starts_on
  readonly ends_on
  readonly sources
  readonly reviewed
  readonly preliminary
  readonly final

  private constructor(props: Props) {
    this.id = props.id
    this.starts_on = props.starts_on
    this.ends_on = props.ends_on
    this.sources = props.sources
    this.reviewed = props.reviewed
    this.preliminary = props.preliminary
    this.final = props.final
    Object.freeze(this)
  }

  /** その日に当てる版。無ければ null。 */
  static on(day: string) {
    const version = IncidentDeadlineRuleValue.VERSIONS.find(
      (candidate) =>
        candidate.starts_on <= day && (candidate.ends_on === null || day <= candidate.ends_on),
    )

    return version ? new IncidentDeadlineRuleValue(version) : null
  }

  /** 確報の期限の日数。不正の目的のおそれがある事態は長い。 */
  finalDays(unlawfulPurpose: boolean) {
    return unlawfulPurpose ? this.final.unlawful_purpose_days : this.final.days
  }
}
