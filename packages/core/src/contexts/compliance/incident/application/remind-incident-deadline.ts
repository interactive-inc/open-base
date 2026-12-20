import {
  incidentReminderCommandSchema,
  type IncidentDeadlineKind,
  type IncidentReminderCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import {
  computeIncidentDeadlines,
  openIncidentDeadlines,
  type IncidentDeadlinePreparation,
} from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

type Context = Readonly<{
  incidents: Pick<IncidentRepository, "readState" | "remind">
  reports: Pick<IncidentReportRepository, "listFor">
}>

/** 合成側がCompanyの名簿とSystemの通知から用意する。 */
export type IncidentReminderPreparation = IncidentDeadlinePreparation &
  Readonly<{
    /** 担当者のアカウント。今日在籍しアカウントと結び付いた人だけを返し、そうでなければ null。 */
    recipientOf: (employeeId: string) => Promise<string | null>
    /** 担当者に知らせる通知の文。同じ事故の同じ期限の同じ日には一度だけ届く。 */
    notify: (
      input: Readonly<{
        incidentId: string
        deadline: IncidentDeadlineKind
        dueOn: string
        accountId: string
        publicationKey: string
      }>,
    ) => readonly D1PreparedStatement[]
  }>

/**
 * 担当者に、未了の期限をSystemの通知で知らせる。対応中で担当者のいる事故の、まだ報告や通知を記録していない期限に
 * 限る。通知の公開の鍵を事故、期限、最後の日で決めるので、同じ依頼を何度送っても通知は一度だけになる。読んだ事故の
 * 版が保存の時にも最新であることを同じバッチで確かめる。
 */
export async function remindIncidentDeadline(
  c: Context,
  incidentId: string,
  input: IncidentReminderCommand,
  preparation: IncidentReminderPreparation,
) {
  const command = incidentReminderCommandSchema.parse(input)
  const state = await c.incidents.readState(incidentId)
  if (!state) return "incident_not_found"
  const { incident } = state
  if (incident.status === "closed") return "incident_closed"
  if (incident.assignee_employee_id === null) return "incident_assignee_unset"
  const reports = await c.reports.listFor([incidentId])
  const deadlines = computeIncidentDeadlines({ incident, reports, ...preparation })
  const due = openIncidentDeadlines(deadlines).find((item) => item.deadline === command.deadline)
  if (!due)
    return deadlines[command.deadline] ? "incident_deadline_met" : "incident_deadline_unavailable"
  const accountId = await preparation.recipientOf(incident.assignee_employee_id)
  if (accountId === null) return "incident_assignee_unavailable"
  const publicationKey = `incident:${incidentId}:${due.deadline}:${due.due_on}`
  const effects = preparation.notify({
    incidentId,
    deadline: due.deadline,
    dueOn: due.due_on,
    accountId,
    publicationKey,
  })
  const conflict = await c.incidents.remind(incidentId, state.revision, effects)
  if (conflict) return conflict
  return {
    incident_id: incidentId,
    deadline: due.deadline,
    due_on: due.due_on,
    publication_key: publicationKey,
  }
}
