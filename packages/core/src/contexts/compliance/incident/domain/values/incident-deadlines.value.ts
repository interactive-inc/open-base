import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import type { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import { IncidentDeadlineRuleValue } from "@open-base/core/compliance/incident/domain/values/incident-deadline-rule.value"

type Props = Readonly<{
  incident: Pick<IncidentEntity, "discoveredAt" | "categories" | "affectedPeople">
  reports: readonly IncidentReportEntity[]
  gdprApplies: boolean
  additionalClosedDates?: ReadonlySet<string> | undefined
  dateOf: (instant: string) => string
}>

/**
 * 記録した区分から求める、報告が要るかもしれないことの目印。要否の判定ではない。1,000人を超えることは、記録した
 * 区分か人数の見込みのどちらかから立てる。
 */
type IncidentCandidates = IncidentEntity["categories"] & Readonly<{ may_need_report: boolean }>

/**
 * 発見時点の規則と訂正後の報告履歴を使い、報告の要否の判定とは独立に期限を求める。
 * 速報は指針の目安、確報は施行規則8条2項の期限。知った日に当てる規則の版が無ければ両方を示さない。
 */
export class IncidentDeadlinesValue {
  /** GDPR 33条。管理者が侵害を知ってから72時間以内に監督機関へ通知する。適用するかは配備の設定で決める。 */
  private static readonly GDPR_RULE = Object.freeze({
    id: "2018-05-25",
    sources: ["Regulation (EU) 2016/679 Article 33(1)"],
    hours: 72,
  })

  readonly rule
  readonly candidates: IncidentCandidates
  readonly preliminary
  readonly final
  readonly gdpr

  constructor(props: Props) {
    const discoveredOn = props.dateOf(props.incident.discoveredAt)
    const version = IncidentDeadlineRuleValue.on(discoveredOn)

    this.rule = version && { id: version.id, sources: version.sources }

    const flags = {
      ...props.incident.categories,
      over_thousand:
        props.incident.categories.over_thousand ||
        (props.incident.affectedPeople?.estimate ?? 0) > 1000,
    }

    this.candidates = { ...flags, may_need_report: Object.values(flags).some(Boolean) }

    // 訂正済みの履歴を先に除き、確報を速報にも数える。
    const corrected = new Set(props.reports.flatMap((report) => report.correctsId ?? []))
    const reports = props.reports.filter((report) => !corrected.has(report.id))

    this.preliminary = version && {
      basis: "guidance" as const,
      from_on: IncidentDeadlinesValue.addDays({
        day: discoveredOn,
        days: version.preliminary.min_days,
      }),
      to_on: IncidentDeadlinesValue.addDays({
        day: discoveredOn,
        days: version.preliminary.max_days,
      }),
      met_at: this.earliestSent({ reports, kinds: ["preliminary_report", "final_report"] }),
    }

    const days = version?.finalDays(flags.unlawful_purpose)

    if (days === undefined) {
      this.final = null
    } else {
      // 知った日を1日目に数え、閉庁日に当たるときだけ実際の期限を後ろへ送る。
      const statutory = IncidentDeadlinesValue.addDays({ day: discoveredOn, days: days - 1 })
      let due = statutory

      const closures: string[] = []

      while (this.isClosed(due) || props.additionalClosedDates?.has(due)) {
        if (props.additionalClosedDates?.has(due)) {
          closures.push(due)
        }

        due = IncidentDeadlinesValue.addDays({ day: due, days: 1 })
      }

      this.final = {
        basis: "law" as const,
        days,
        statutory_on: statutory,
        ...(closures.length ? { additional_closed_dates: closures } : {}),
        due_on: due,
        met_at: this.earliestSent({ reports, kinds: ["final_report"] }),
      }
    }

    if (props.gdprApplies) {
      const due = new Date(
        Date.parse(props.incident.discoveredAt) +
          IncidentDeadlinesValue.GDPR_RULE.hours * 3_600_000,
      ).toISOString()

      this.gdpr = {
        basis: "law" as const,
        rule: IncidentDeadlinesValue.GDPR_RULE.id,
        due_at: due,
        due_on: props.dateOf(due),
        met_at: this.earliestSent({ reports, kinds: ["gdpr_notification"] }),
      }
    } else {
      this.gdpr = null
    }

    Object.freeze(this)
  }

  /** 未了の期限と、その最後の日。速報は目安の最後の日を使う。 */
  open() {
    const open: Array<{ deadline: "preliminary" | "final" | "gdpr"; due_on: string }> = []

    if (this.preliminary?.met_at === null) {
      open.push({ deadline: "preliminary", due_on: this.preliminary.to_on })
    }

    if (this.final?.met_at === null) {
      open.push({ deadline: "final", due_on: this.final.due_on })
    }

    if (this.gdpr?.met_at === null) {
      open.push({ deadline: "gdpr", due_on: this.gdpr.due_on })
    }

    return open
  }

  static addDays(props: Readonly<{ day: string; days: number }>) {
    const midnight = Date.parse(`${props.day}T00:00:00.000Z`)

    return new Date(midnight + props.days * 86_400_000).toISOString().slice(0, 10)
  }

  /** 土日と年末年始を閉庁日とする。追加の日付は導入先の設定を使う。 */
  private isClosed(day: string) {
    const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay()
    const monthDay = day.slice(5)

    return weekday === 0 || weekday === 6 || monthDay >= "12-29" || monthDay <= "01-03"
  }

  private earliestSent(
    props: Readonly<{
      reports: readonly IncidentReportEntity[]
      kinds: readonly IncidentReportEntity["kind"][]
    }>,
  ) {
    let earliest: string | null = null

    for (const report of props.reports) {
      if (!props.kinds.includes(report.kind)) {
        continue
      }

      if (earliest === null || Date.parse(report.sentAt) < Date.parse(earliest)) {
        earliest = report.sentAt
      }
    }

    return earliest
  }
}
