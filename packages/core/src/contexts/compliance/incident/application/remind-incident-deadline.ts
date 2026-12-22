import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import type { IncidentNotificationAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-notification.adapter"
import type { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentDeadlines } from "@open-base/core/compliance/incident/lib/reporting/incident-deadlines"

type Deps = Readonly<{
  directoryAdapter: IncidentDirectoryAdapter
  today: string
  gdprApplies: boolean
  dateOf: (instant: string) => string
  notificationAdapter: IncidentNotificationAdapter
  now: Date
  incidentsRepository: IncidentRepository
  reportsRepository: IncidentReportRepository
}>

type Props = Readonly<{ incidentId: string; deadline: "preliminary" | "final" | "gdpr" }>

/**
 * 担当者に、未了の期限をSystemの通知で知らせる。対応中で担当者のいる事故の、まだ報告や通知を記録していない期限に
 * 限る。通知の公開の鍵を事故、期限、最後の日で決めるので、同じ依頼を何度送っても通知は一度だけになる。読んだ事故の
 * 版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class RemindIncidentDeadline {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const state = await this.deps.incidentsRepository.readState(props.incidentId)

    if (!state) {
      return new NotFoundError("incident_not_found")
    }

    const incident = state.incident

    if (incident.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (incident.assignee_employee_id === null) {
      return new ConflictError("incident_assignee_unset")
    }

    const reports = await this.deps.reportsRepository.listFor([props.incidentId])

    const deadlines = new IncidentDeadlines({
      incident,
      reports,
      dateOf: this.deps.dateOf,
      gdprApplies: this.deps.gdprApplies,
    })

    const due = deadlines.open().find((item) => item.deadline === props.deadline)

    if (!due) {
      return deadlines[props.deadline]
        ? new ConflictError("incident_deadline_met")
        : new ConflictError("incident_deadline_unavailable")
    }

    const accountId = await this.deps.directoryAdapter.recipientOf(
      incident.assignee_employee_id,
      this.deps.today,
    )

    if (accountId instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: accountId })
    }

    if (accountId === null) {
      return new ConflictError("incident_assignee_unavailable")
    }

    const publicationKey = `incident:${props.incidentId}:${due.deadline}:${due.due_on}`

    const effects = this.deps.notificationAdapter.publication(
      {
        revision: state.revision,
        incidentId: props.incidentId,
        deadline: due.deadline,
        dueOn: due.due_on,
        accountId,
        publicationKey,
      },
      this.deps.now,
    )

    if (effects instanceof Error) {
      return new UnavailableError("incident_notification_unavailable", undefined, {
        cause: effects,
      })
    }

    const conflict = await this.deps.incidentsRepository.remind(
      props.incidentId,
      state.revision,
      effects,
    )

    if (conflict) {
      return conflict
    }

    return {
      incident_id: props.incidentId,
      deadline: due.deadline,
      due_on: due.due_on,
      publication_key: publicationKey,
    }
  }
}
