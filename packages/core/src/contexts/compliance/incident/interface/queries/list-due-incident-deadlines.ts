import { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import { UnavailableError } from "@open-base/core/lib/errors"
import { groupBy } from "@open-base/core/lib/utils"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentDeadlinesValue } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"

type Props = Readonly<{
  gdprApplies: boolean
  additionalClosedDates?: ReadonlySet<string> | undefined
  dateOf: (instant: string) => string
  today: string
  needsAssignment: boolean
  until: string
  offset: number
  limit: number
}>

/**
 * 対応中の事故のうち、`until` の日までに最後の日が来る未了の期限を持つものを返す。報告の要否の判定にかかわらず
 * 示す。対応中の事故を `offset` から `limit` 件読み、その中から選ぶ。
 */
export class ListDueIncidentDeadlines {
  private readonly directory
  private readonly incidentsRepository
  private readonly reportsRepository

  constructor(c: Context) {
    this.directory = new IncidentDirectoryAdapter(c)
    this.incidentsRepository = new IncidentRepository(c)
    this.reportsRepository = new IncidentReportRepository(c)
    Object.freeze(this)
  }

  async execute(props: Props) {
    const incidents = await this.incidentsRepository.open({
      offset: props.offset,
      limit: props.limit,
    })

    const found = await this.reportsRepository.listFor(incidents.map((incident) => incident.id))

    const reports = groupBy(found.reports, (report) => report.incidentId)

    const data = incidents.flatMap((incident) => {
      const computed = new IncidentDeadlinesValue({
        incident,
        reports: reports.get(incident.id) ?? [],
        gdprApplies: props.gdprApplies,
        additionalClosedDates: props.additionalClosedDates,
        dateOf: props.dateOf,
      })

      const due = computed.open().filter((item) => item.due_on <= props.until)

      if (due.length === 0) {
        return []
      }

      return [
        {
          id: incident.id,
          revision: incident.revision,
          title: incident.title,
          kind: incident.kind,
          discovered_at: incident.discoveredAt,
          assignee_employee_id: incident.assigneeEmployeeId,
          due,
          deadlines: computed,
        },
      ]
    })

    const owners = await this.directory.recipients(
      [
        ...new Set(
          data.flatMap((row) => (row.assignee_employee_id ? [row.assignee_employee_id] : [])),
        ),
      ],
      props.today,
    )

    if (owners instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: owners })
    }

    return {
      data: data.flatMap((row) => {
        const assignment = !row.assignee_employee_id
          ? "unassigned"
          : owners.has(row.assignee_employee_id)
            ? "assigned"
            : "unavailable"

        if (props.needsAssignment && assignment === "assigned") {
          return []
        }

        return [
          {
            ...row,
            assignment,
            next: assignment === "assigned" ? "check_report" : "assign_employee",
          },
        ]
      }),
      next_offset: incidents.length === props.limit ? props.offset + props.limit : null,
    }
  }
}
