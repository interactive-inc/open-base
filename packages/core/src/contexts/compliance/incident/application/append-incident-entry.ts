import {
  incidentEntryCommandSchema,
  type IncidentEntryCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentEntryRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-entry.repository"

type Context = Readonly<{
  incidents: Pick<IncidentRepository, "readState" | "requireRevision">
  entries: Pick<IncidentEntryRepository, "load" | "readCorrected" | "save">
}>

/**
 * 事故に経過を一件足す。同じ冪等キーの再送は記録済みの経過を返し、内容が違えば拒否する。同じ識別子の経過は足さない。
 * 終了した事故には追記せず、読んだ事故の版が保存の時にも最新であることを同じバッチで確かめる。訂正は同じ事故の同じ
 * 種類の記録を一度だけ指し、元の記録は残す。
 */
export async function appendIncidentEntry(
  c: Context,
  input: IncidentEntryCommand,
  key: string,
  now: Date,
) {
  const command = incidentEntryCommandSchema.parse(input)
  const { replay, existing } = await c.entries.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "incident_entry_exists"
  const state = await c.incidents.readState(command.incident_id)
  if (!state) return "incident_not_found"
  const correction =
    command.corrects_id === null
      ? { corrected: null, alreadyCorrected: false }
      : await c.entries.readCorrected(command.corrects_id)
  const entry = IncidentEntryEntity.append(command, {
    status: state.incident.status,
    now,
    ...correction,
  })
  if (typeof entry === "string") return entry
  return c.entries.save(entry, key, [
    c.incidents.requireRevision(command.incident_id, state.revision),
  ])
}
