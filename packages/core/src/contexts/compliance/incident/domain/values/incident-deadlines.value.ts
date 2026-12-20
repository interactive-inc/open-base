import {
  INCIDENT_GDPR_RULE,
  incidentDeadlineRuleOn,
} from "@open-base/core/compliance/incident/domain/catalogs/incident-deadline-rule.catalog"
import type {
  IncidentCategories,
  IncidentCommand,
  IncidentDeadlineKind,
  IncidentReportCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"

/** 期限の計算に使う報告と通知の記録。 */
export type IncidentDeadlineReport = Pick<
  IncidentReportCommand,
  "id" | "kind" | "sent_at" | "corrects_id"
>

/** 合成側が配備の設定と会社の時間帯から用意する。 */
export type IncidentDeadlinePreparation = Readonly<{
  /** 配備でGDPRの72時間の通知を当てるか。 */
  gdprApplies: boolean
  /** 時刻を会社の暦日に直す。 */
  dateOf: (instant: string) => string
}>

export type IncidentDeadlineInput = IncidentDeadlinePreparation &
  Readonly<{
    incident: Pick<IncidentCommand, "discovered_at" | "categories" | "affected_people">
    reports: readonly IncidentDeadlineReport[]
  }>

/**
 * 記録した区分から求める、報告が要るかもしれないことの目印。要否の判定ではない。1,000人を超えることは、記録した
 * 区分か人数の見込みのどちらかから立てる。
 */
export type IncidentCandidates = IncidentCategories & Readonly<{ may_need_report: boolean }>

export type IncidentDeadlines = Readonly<{
  rule: Readonly<{ id: string; sources: readonly string[] }> | null
  candidates: IncidentCandidates
  /** 速報の目安。法令の期限ではない。 */
  preliminary: Readonly<{
    basis: "guidance"
    from_on: string
    to_on: string
    met_at: string | null
  }> | null
  /** 確報の期限。`statutory_on` は知った日を1日目に数えた日、`due_on` は閉庁日を後ろへ送った日。 */
  final: Readonly<{
    basis: "law"
    days: number
    statutory_on: string
    due_on: string
    met_at: string | null
  }> | null
  /** GDPRの監督機関への通知の期限。設定で当てるときだけ示す。 */
  gdpr: Readonly<{
    basis: "law"
    rule: string
    due_at: string
    due_on: string
    met_at: string | null
  }> | null
}>

const DAY = 86_400_000

/** 暦日に日数を足す。 */
export function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10)
}

/** 土日か、年末年始の閉庁日（12月29日から1月3日）か。国民の祝日はまだ持たない。 */
function isClosed(day: string) {
  const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay()
  const monthDay = day.slice(5)
  return weekday === 0 || weekday === 6 || monthDay >= "12-29" || monthDay <= "01-03"
}

/** 閉庁日でない日まで後ろへ送る。 */
function rollOver(day: string) {
  let current = day
  while (isClosed(current)) current = addDays(current, 1)
  return current
}

/** 区分と人数の見込みから、報告が要るかもしれないことの目印を立てる。 */
export function incidentCandidatesOf(
  incident: Pick<IncidentCommand, "categories" | "affected_people">,
): IncidentCandidates {
  const { categories } = incident
  const overThousand = categories.over_thousand || (incident.affected_people?.estimate ?? 0) > 1000
  const flags = { ...categories, over_thousand: overThousand }
  return { ...flags, may_need_report: Object.values(flags).some(Boolean) }
}

/** 訂正された記録を除いて、種類ごとに最も早く送った時刻。 */
function earliestSent(reports: readonly IncidentDeadlineReport[], kinds: readonly string[]) {
  const corrected = new Set(reports.flatMap((report) => report.corrects_id ?? []))
  const times = reports
    .filter((report) => !corrected.has(report.id) && kinds.includes(report.kind))
    .map((report) => report.sent_at)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  return times[0] ?? null
}

/**
 * 発見した日時から報告の期限を求める。報告の要否の判定の前でも、判定の結果にかかわらず示す。速報は委員会の指針の
 * 目安で、確報は施行規則8条2項の期限。確報を送った記録は速報も兼ねる。GDPRの通知は設定で当てるときだけ示す。
 * 知った日に当てる規則の版が無ければ、速報と確報は示さない。
 */
export function computeIncidentDeadlines(input: IncidentDeadlineInput): IncidentDeadlines {
  const { incident, reports } = input
  const discoveredOn = input.dateOf(incident.discovered_at)
  const version = incidentDeadlineRuleOn(discoveredOn)
  const candidates = incidentCandidatesOf(incident)
  const preliminary = version && {
    basis: "guidance" as const,
    from_on: addDays(discoveredOn, version.preliminary.min_days),
    to_on: addDays(discoveredOn, version.preliminary.max_days),
    met_at: earliestSent(reports, ["preliminary_report", "final_report"]),
  }
  const days = candidates.unlawful_purpose
    ? version?.final.unlawful_purpose_days
    : version?.final.days
  const statutory = days === undefined ? null : addDays(discoveredOn, days - 1)
  const final =
    days === undefined || statutory === null
      ? null
      : {
          basis: "law" as const,
          days,
          statutory_on: statutory,
          due_on: rollOver(statutory),
          met_at: earliestSent(reports, ["final_report"]),
        }
  const gdprAt = new Date(Date.parse(incident.discovered_at) + INCIDENT_GDPR_RULE.hours * 3_600_000)
  const gdpr = input.gdprApplies
    ? {
        basis: "law" as const,
        rule: INCIDENT_GDPR_RULE.id,
        due_at: gdprAt.toISOString(),
        due_on: input.dateOf(gdprAt.toISOString()),
        met_at: earliestSent(reports, ["gdpr_notification"]),
      }
    : null
  return {
    rule: version && { id: version.id, sources: version.sources },
    candidates,
    preliminary,
    final,
    gdpr,
  }
}

/** 未了の期限と、その最後の日。速報は目安の最後の日を使う。 */
export function openIncidentDeadlines(deadlines: IncidentDeadlines) {
  const open: Array<{ deadline: IncidentDeadlineKind; due_on: string }> = []
  if (deadlines.preliminary && deadlines.preliminary.met_at === null)
    open.push({ deadline: "preliminary", due_on: deadlines.preliminary.to_on })
  if (deadlines.final && deadlines.final.met_at === null)
    open.push({ deadline: "final", due_on: deadlines.final.due_on })
  if (deadlines.gdpr && deadlines.gdpr.met_at === null)
    open.push({ deadline: "gdpr", due_on: deadlines.gdpr.due_on })
  return open
}
