import type {
  IncidentCommand,
  IncidentReportCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import type { IncidentState } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
export const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

/** 事故の最新の状態。 */
export function stateOf(incident: IncidentCommand): IncidentState {
  return {
    incident,
    revision: incident.expected_revision + 1,
    recordedAt: "2027-04-10T01:00:00.000Z",
  }
}

/** 事故の状態を読む偽物。版の確認の文は名前だけを持つ。 */
export function incidentsOf(incident: IncidentCommand | null) {
  return {
    readState: async () => (incident ? stateOf(incident) : null),
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
  }
}

/** 保存済みの報告と通知の記録。読み出しと同じ形にする。 */
export function storedReportOf(report: IncidentReportCommand) {
  const { expected_revision: _, ...rest } = report
  return {
    ...rest,
    record_id: report.id,
    revision: 1,
    recorded_at: report.sent_at,
    actor_account_id: "abababab-abab-4bab-8bab-abababababab",
  }
}
