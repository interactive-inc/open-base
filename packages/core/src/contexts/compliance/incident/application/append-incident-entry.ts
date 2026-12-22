import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentEntryRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-entry.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"

type Deps = Readonly<{
  incidentsRepository: IncidentRepository
  entriesRepository: IncidentEntryRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  incident_id: string
  kind: "investigation" | "containment" | "recovery" | "prevention"
  occurred_at: string
  body: string
  evidence: { type: "audit_event" | "observability"; id: string }[]
  corrects_id: string | null
  key: string
  now: Date
}>

/**
 * 事故に経過を一件足す。同じ冪等キーの再送は記録済みの経過を返し、内容が違えば拒否する。同じ識別子の経過は足さない。
 * 終了した事故には追記せず、読んだ事故の版が保存の時にも最新であることを同じバッチで確かめる。訂正は同じ事故の同じ
 * 種類の記録を一度だけ指し、元の記録は残す。
 */
export class AppendIncidentEntry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.entriesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "now"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("incident_entry_exists")
    const state = await this.deps.incidentsRepository.readState(props.incident_id)
    if (!state) return new NotFoundError("incident_not_found")
    const correction =
      props.corrects_id === null
        ? { corrected: null, alreadyCorrected: false }
        : await this.deps.entriesRepository.readCorrected(props.corrects_id)
    const entry = IncidentEntryEntity.append(omitKeys(props, ["key", "now"]), {
      status: state.incident.status,
      now: props.now,
      ...correction,
    })
    if (entry instanceof ApplicationError) return entry
    return this.deps.entriesRepository.save(entry, props.key, [
      this.deps.incidentsRepository.requireRevision(props.incident_id, state.revision),
    ])
  }
}
