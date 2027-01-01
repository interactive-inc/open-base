import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import type { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import { calendarDate } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentDeadlinesValue } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"

type Deps = Readonly<{
  directoryAdapter: IncidentDirectoryAdapter
  incidentsRepository: IncidentRepository
  reportsRepository: IncidentReportRepository
}>

type Props = Readonly<{
  incidentId: string
  deadline: "preliminary" | "final" | "gdpr"
  today: string
  timeZone: string | undefined
  gdprApplies: boolean
  additionalClosedDates?: ReadonlySet<string> | undefined
}>

/**
 * 担当者に、未了の期限をSystemの通知で知らせる。対応中で担当者のいる事故の、まだ報告や通知を記録していない期限に
 * 限る。通知の公開の鍵を事故、期限、最後の日、担当者で決めるので、同じ依頼を何度送っても一人に一度だけ届き、担当者を
 * 替えた後は新しい担当者にも届く。読んだ事故の版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class RemindIncidentDeadline {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const timeZone = props.timeZone

    if (!timeZone) {
      return new UnavailableError("company_time_zone_unavailable")
    }

    const state = await this.deps.incidentsRepository.readState(props.incidentId)

    if (!state) {
      return new NotFoundError("incident_not_found")
    }

    if (state.incident.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (state.incident.assigneeEmployeeId === null) {
      return new ConflictError("incident_assignee_unset")
    }

    const found = await this.deps.reportsRepository.listFor([props.incidentId])

    const deadlines = new IncidentDeadlinesValue({
      incident: state.incident,
      reports: found.reports,
      dateOf: (instant) => calendarDate(instant, timeZone),
      gdprApplies: props.gdprApplies,
      additionalClosedDates: props.additionalClosedDates,
    })

    const due = deadlines.open().find((item) => item.deadline === props.deadline)

    if (!due) {
      return deadlines[props.deadline]
        ? new ConflictError("incident_deadline_met")
        : new ConflictError("incident_deadline_unavailable")
    }

    const accountId = await this.deps.directoryAdapter.recipientOf(
      state.incident.assigneeEmployeeId,
      props.today,
    )

    if (accountId instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: accountId })
    }

    if (accountId === null) {
      return new ConflictError("incident_assignee_unavailable")
    }

    const publicationKey = `incident:${props.incidentId}:${due.deadline}:${due.due_on}:${state.incident.assigneeEmployeeId}`

    const refused = await this.deps.incidentsRepository.remind({
      revision: state.revision,
      incidentId: props.incidentId,
      deadline: due.deadline,
      dueOn: due.due_on,
      accountId,
      publicationKey,
    })

    if (refused) {
      return refused
    }

    return {
      incident_id: props.incidentId,
      deadline: due.deadline,
      due_on: due.due_on,
      publication_key: publicationKey,
    }
  }
}
