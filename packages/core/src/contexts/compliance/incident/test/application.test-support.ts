import {
  incidentOf,
  reportOf,
  savedIncidentOf,
  savedReportOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

/** 事故の最新の状態。 */
export function stateOf(command: ReturnType<typeof incidentOf>) {
  const incident = savedIncidentOf(command)
  return {
    incident,
    revision: incident.revision,
    recordedAt: "2027-04-10T01:00:00.000Z",
  }
}

/** 事故の状態を読む偽物。 */
export function incidentsOf(incident: ReturnType<typeof incidentOf> | null) {
  return {
    readState: async () => (incident ? stateOf(incident) : null),
  }
}

/** 保存済みの報告と通知の記録。期限の計算に使う方だけを持つ。 */
export function storedReportsOf(reports: ReturnType<typeof reportOf>[]) {
  return { records: [], reports: reports.map(savedReportOf) }
}
