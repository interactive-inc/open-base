import {
  incidentCommandSchema,
  type IncidentCommand,
  type IncidentDiscoverer,
} from "@open-base/core/compliance/incident/domain/incident-command"
import { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"

type Context = Readonly<{ incidents: Pick<IncidentRepository, "load" | "save"> }>

/** 合成側がSystemの主体とCompanyの名簿から用意する。 */
export type IncidentPreparation = Readonly<{
  now: Date
  /** 発見者の主体が記録されているか。文字の発見者は確かめない。 */
  checkDiscoverer: (
    discoverer: IncidentDiscoverer,
  ) => Promise<"incident_discoverer_not_found" | null>
  /** 担当者が今日在籍し、アカウントと結び付いているか。 */
  checkAssignee: (employeeId: string) => Promise<"incident_assignee_not_found" | null>
}>

/**
 * 事故の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版で発見者の主体を、
 * 担当者を替える版で担当者の在籍を確かめる。版の競合は保存の側で後の方を取り消す。
 */
export async function saveIncident(
  c: Context,
  input: IncidentCommand,
  key: string,
  preparation: IncidentPreparation,
) {
  const command = incidentCommandSchema.parse(input)
  const { replay, state } = await c.incidents.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const previous = state?.incident ?? null
  const incident = IncidentEntity.change(previous, command, preparation.now)
  if (typeof incident === "string") return incident
  if (!previous) {
    const discoverer = await preparation.checkDiscoverer(command.discoverer)
    if (discoverer) return discoverer
  }
  const assignee = command.assignee_employee_id
  if (assignee !== null && assignee !== previous?.assignee_employee_id) {
    const failure = await preparation.checkAssignee(assignee)
    if (failure) return failure
  }
  return c.incidents.save(incident, key)
}
