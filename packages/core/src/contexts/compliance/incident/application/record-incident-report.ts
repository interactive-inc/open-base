import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"

type Deps = Readonly<{
  incidentsRepository: IncidentRepository
  reportsRepository: IncidentReportRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  incident_id: string
  kind: "other" | "preliminary_report" | "final_report" | "gdpr_notification" | "person_notice"
  recipient: { type: "other" | "affected_people" | "regulator"; description: string | null }
  sent_at: string
  content:
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "text_hash"; sha256: string }
  note: string | null
  corrects_id: string | null
  key: string
  now: Date
  decidedByHuman: boolean
}>

/**
 * 報告と通知を送った記録を一件足す。同じ冪等キーの再送は記録済みの記録を返し、内容が違えば拒否する。人が本人の
 * セッションで記録し、読んだ事故の版が保存の時にも最新であることを同じバッチで確かめる。何も送らない。
 */
export class RecordIncidentReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.reportsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "now", "decidedByHuman"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("incident_report_exists")
    const state = await this.deps.incidentsRepository.readState(props.incident_id)
    if (!state) return new NotFoundError("incident_not_found")
    const correction =
      props.corrects_id === null
        ? { corrected: null, alreadyCorrected: false }
        : await this.deps.reportsRepository.readCorrected(props.corrects_id)
    const report = IncidentReportEntity.append(omitKeys(props, ["key", "now", "decidedByHuman"]), {
      now: props.now,
      decidedByHuman: props.decidedByHuman,
      status: state.incident.status,
      discoveredAt: state.incident.discovered_at,
      ...correction,
    })
    if (report instanceof ApplicationError) return report
    return this.deps.reportsRepository.save(report, props.key, [
      this.deps.incidentsRepository.requireRevision(props.incident_id, state.revision),
    ])
  }
}
