import { AccidentReportRule } from "@open-base/core/safety/accident/lib/reporting/accident-report.rule"

type AccidentOutcome = (typeof AccidentReportDue.ACCIDENT_OUTCOMES)[number]

type Accident = Readonly<{
  occurred_at: string
  outcome: AccidentOutcome
  absence_days: number | null
}>

/**
 * 記録した結果と休業の日数から示す、労働者死傷病報告の出し方の目安。遅滞なく、四半期の期限の日、報告の対象にならない、
 * 日数が決まらず示せない、当てる規則が無い、のどれか。事業者が記録した結果と日数だけを使い、労働災害に当たるかや休業の
 * 日数の数え方は判定しない。出すかどうかは事業者が決める。
 */
type ReportDeadline =
  | Readonly<{ kind: "without_delay" }>
  | Readonly<{ kind: "quarterly"; year: number; quarter: number; due_on: string }>
  | Readonly<{ kind: "not_applicable" }>
  | Readonly<{ kind: "undetermined" }>
  | Readonly<{ kind: "no_rule" }>

export class AccidentReportDue {
  private constructor() {}

  /** 労働災害の結果。死亡、休業、休業なし。事業者が記録した結果で、労働災害に当たるかは判定しない。 */

  static readonly ACCIDENT_OUTCOMES = ["death", "absence", "no_absence"] as const

  /** 発生の日。日時に書いた時差の日付のまま読む。 */

  static accidentOccurredOn(accident: Pick<Accident, "occurred_at">) {
    return accident.occurred_at.slice(0, 10)
  }

  static accidentReportDueOf(
    accident: Pick<Accident, "occurred_at" | "outcome" | "absence_days">,
  ): ReportDeadline {
    const day = AccidentReportDue.accidentOccurredOn(accident)
    const rule = AccidentReportRule.accidentReportRuleOn(day)

    if (!rule) {
      return { kind: "no_rule" }
    }

    if (accident.outcome === "no_absence") {
      return { kind: "not_applicable" }
    }

    if (accident.outcome === "death") {
      return { kind: "without_delay" }
    }

    if (accident.absence_days === null) {
      return { kind: "undetermined" }
    }

    if (accident.absence_days >= rule.quarterly_below_days) {
      return { kind: "without_delay" }
    }

    const year = Number(day.slice(0, 4))
    const quarter = Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1
    // 四半期の最後の月の翌月の末日は、翌々月の0日。
    const due = new Date(Date.UTC(year, quarter * 3 + 1, 0))

    return { kind: "quarterly", year, quarter, due_on: due.toISOString().slice(0, 10) }
  }

  /** 発生の日が属する四半期。 */

  static accidentQuarterOf(accident: Pick<Accident, "occurred_at">) {
    const day = AccidentReportDue.accidentOccurredOn(accident)

    return {
      year: Number(day.slice(0, 4)),
      quarter: Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1,
    }
  }
}
