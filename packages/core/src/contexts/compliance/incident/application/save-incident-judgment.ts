import {
  incidentJudgmentCommandSchema,
  type IncidentJudgmentCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"

type Context = Readonly<{
  incidents: Pick<IncidentRepository, "readState" | "requireRevision">
  judgments: Pick<IncidentJudgmentRepository, "load" | "save">
}>

/**
 * 報告の要否の判定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。人が本人の
 * セッションで記録し、判定に使った事故の版が保存の時にも最新であることを同じバッチで確かめる。判定を変える版は
 * 理由を求め、前の版を残す。
 */
export async function saveIncidentJudgment(
  c: Context,
  input: IncidentJudgmentCommand,
  key: string,
  preparation: Readonly<{ now: Date; decidedByHuman: boolean }>,
) {
  const command = incidentJudgmentCommandSchema.parse(input)
  const { replay, latest } = await c.judgments.load(command.incident_id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.incident_id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.incidents.readState(command.incident_id)
  if (!state) return "incident_not_found"
  const judgment = IncidentJudgmentEntity.change(latest, command, {
    ...preparation,
    status: state.incident.status,
    incidentRevision: state.revision,
    discoveredAt: state.incident.discovered_at,
  })
  if (typeof judgment === "string") return judgment
  return c.judgments.save(judgment, key, [
    c.incidents.requireRevision(command.incident_id, state.revision),
  ])
}
