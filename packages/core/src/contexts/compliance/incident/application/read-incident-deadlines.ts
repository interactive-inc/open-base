import type { IncidentCommand } from "@open-base/core/compliance/incident/domain/incident-command"
import {
  computeIncidentDeadlines,
  openIncidentDeadlines,
  type IncidentDeadlinePreparation,
  type IncidentDeadlines,
} from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

type Subject = Pick<IncidentCommand, "id" | "discovered_at" | "categories" | "affected_people">

/** 事故ごとに、報告と通知の記録を読んで期限を求める。 */
export async function readIncidentDeadlines(
  c: Readonly<{ reports: Pick<IncidentReportRepository, "listFor"> }>,
  incidents: readonly Subject[],
  preparation: IncidentDeadlinePreparation,
): Promise<ReadonlyMap<string, IncidentDeadlines>> {
  const reports = await c.reports.listFor(incidents.map((incident) => incident.id))
  return new Map(
    incidents.map((incident) => [
      incident.id,
      computeIncidentDeadlines({
        incident,
        reports: reports.filter((report) => report.incident_id === incident.id),
        ...preparation,
      }),
    ]),
  )
}

/**
 * 対応中の事故のうち、`until` の日までに最後の日が来る未了の期限を持つものを返す。報告の要否の判定にかかわらず
 * 示す。対応中の事故を `offset` から `limit` 件読み、その中から選ぶ。
 */
export async function listDueIncidentDeadlines(
  c: Readonly<{
    incidents: Pick<IncidentRepository, "open">
    reports: Pick<IncidentReportRepository, "listFor">
  }>,
  query: Readonly<{ until: string; offset: number; limit: number }>,
  preparation: IncidentDeadlinePreparation,
) {
  const incidents = await c.incidents.open({ offset: query.offset, limit: query.limit })
  const deadlines = await readIncidentDeadlines(c, incidents, preparation)
  const data = incidents.flatMap((incident) => {
    const computed = deadlines.get(incident.id)!
    const due = openIncidentDeadlines(computed).filter((item) => item.due_on <= query.until)
    if (due.length === 0) return []
    return [
      {
        id: incident.id,
        revision: incident.revision,
        title: incident.title,
        kind: incident.kind,
        discovered_at: incident.discovered_at,
        assignee_employee_id: incident.assignee_employee_id,
        due,
        deadlines: computed,
      },
    ]
  })
  return {
    data,
    next_offset: incidents.length === query.limit ? query.offset + query.limit : null,
  }
}
