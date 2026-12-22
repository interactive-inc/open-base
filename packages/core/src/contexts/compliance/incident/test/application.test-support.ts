import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import type { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"

type IncidentState = Readonly<{
  incident: IncidentChange
  revision: number
  recordedAt: string
}>

/** 事故の最新の状態。 */
export function stateOf(incident: IncidentChange): IncidentState {
  return {
    incident,
    revision: incident.expected_revision + 1,
    recordedAt: "2027-04-10T01:00:00.000Z",
  }
}

/** 事故の状態を読む偽物。 */
export function incidentsOf(incident: IncidentChange | null) {
  return {
    readState: async () => (incident ? stateOf(incident) : null),
  }
}

/** 保存済みの報告と通知の記録。読み出しと同じ形にする。 */
export function storedReportOf(report: IncidentReportChange) {
  const { expected_revision: _, ...rest } = report
  return {
    ...rest,
    record_id: report.id,
    revision: 1,
    recorded_at: report.sent_at,
    actor_account_id: "abababab-abab-4bab-8bab-abababababab",
  }
}
