import {
  incidentReportCommandSchema,
  type IncidentReportCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

type Context = Readonly<{
  incidents: Pick<IncidentRepository, "readState" | "requireRevision">
  reports: Pick<IncidentReportRepository, "load" | "readCorrected" | "save">
}>

/**
 * 報告と通知を送った記録を一件足す。同じ冪等キーの再送は記録済みの記録を返し、内容が違えば拒否する。人が本人の
 * セッションで記録し、読んだ事故の版が保存の時にも最新であることを同じバッチで確かめる。何も送らない。
 */
export async function recordIncidentReport(
  c: Context,
  input: IncidentReportCommand,
  key: string,
  preparation: Readonly<{ now: Date; decidedByHuman: boolean }>,
) {
  const command = incidentReportCommandSchema.parse(input)
  const { replay, existing } = await c.reports.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "incident_report_exists"
  const state = await c.incidents.readState(command.incident_id)
  if (!state) return "incident_not_found"
  const correction =
    command.corrects_id === null
      ? { corrected: null, alreadyCorrected: false }
      : await c.reports.readCorrected(command.corrects_id)
  const report = IncidentReportEntity.append(command, {
    ...preparation,
    status: state.incident.status,
    discoveredAt: state.incident.discovered_at,
    ...correction,
  })
  if (typeof report === "string") return report
  return c.reports.save(report, key, [
    c.incidents.requireRevision(command.incident_id, state.revision),
  ])
}
