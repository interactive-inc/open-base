import { z } from "zod"

type Props = Readonly<{
  type: "checkup" | "interview" | "stress_check_round" | "stress_check_result"
  /** 最後の版を記録した日。 */
  last_recorded_on: string
}>

/**
 * 保存の期間の規則の版。記録の種類ごとに、年数と条文を持つ。`starts_on` は施行日、`ends_on` は最後に当てる日で、null は
 * 終わりの定めが無いことを表す。公開した版の値は変えず、改正は新しい版を足して前の版の `ends_on` を決める。
 * `years` が null の種類は法令の保存の期間が無く、消去の期限を示さない。
 */
type HealthRetentionRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  /** 条文と、条文を確かめた資料。 */
  sources: readonly string[]
  reviewed: string
  years: Readonly<Record<Props["type"], number | null>>
}>

/**
 * 労働安全衛生規則51条（健康診断個人票を5年）、52条の6（長時間の労働などの面接指導の結果の記録を5年）、52条の18
 * （ストレスチェックの後の面接指導の結果の記録を5年）、52条の13第2項（同意を得て受け取ったストレスチェックの結果の
 * 記録を5年）。研究開発の業務（52条の7の2第2項）と高度プロフェッショナル制度（52条の7の4第2項）の面接指導も52条の6を
 * 準用して5年。実施の記録は個人の結果を持たず、法令の保存の期間を当てない。条文の施行日は記録しておらず（要確認）、
 * 最初の版は始まりの日を持たない。
 */
const RETENTION_RULE_VERSIONS: readonly HealthRetentionRuleVersion[] = [
  {
    id: "2026-12-20",
    starts_on: null,
    ends_on: null,
    sources: [
      "https://laws.e-gov.go.jp/law/347AC0000000057 第66条の3 第66条の8第3項 第66条の10第2項 第66条の10第4項",
      "https://laws.e-gov.go.jp/law/347M50002000032 第51条 第52条の6 第52条の7の2第2項 第52条の7の4第2項 第52条の13第2項 第52条の18",
    ],
    reviewed: "2026-12-20",
    years: {
      checkup: 5,
      interview: 5,
      stress_check_round: null,
      stress_check_result: 5,
    },
  },
]

const schema = z.strictObject({
  type: z.enum(["checkup", "interview", "stress_check_round", "stress_check_result"]),
  last_recorded_on: z.iso.date(),
})

/** 健康の記録の保存の期間。記録の種類と、最後の版を記録した日で決まる。 */
export class HealthRetentionValue {
  readonly type
  readonly last_recorded_on

  constructor(props: Props) {
    const value = schema.parse(props)

    this.type = value.type
    this.last_recorded_on = value.last_recorded_on
    Object.freeze(this)
  }

  /** 最後の版を記録した日に当てる規則の版。無ければ null。 */
  get rule() {
    return (
      RETENTION_RULE_VERSIONS.find(
        (version) =>
          (version.starts_on === null || version.starts_on <= this.last_recorded_on) &&
          (version.ends_on === null || this.last_recorded_on <= version.ends_on),
      ) ?? null
    )
  }

  /**
   * 記録を保存する最後の日。最後の版を記録した日に、その日に当てる規則の年数を足した同じ月日にする。法令の「五年間保存」
   * より一日長く残す側に倒している。2月29日は3月1日にし、SQLiteの `date(x, '+N years')` と同じ値になる。期間の定めが
   * 無い種類と、当てる規則が無い日は null。
   */
  get retainUntil() {
    const years = this.rule?.years[this.type] ?? null

    if (years === null) {
      return null
    }

    const value = new Date(`${this.last_recorded_on}T00:00:00Z`)

    value.setUTCFullYear(value.getUTCFullYear() + years)

    return value.toISOString().slice(0, 10)
  }
}
