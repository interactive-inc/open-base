import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"

type Deps = Readonly<{
  incidentsRepository: IncidentRepository
  judgmentsRepository: IncidentJudgmentRepository
}>

type Props = Readonly<{
  incident_id: string
  expected_revision: number
  incident_revision: number
  result: "reportable" | "not_reportable"
  judged_at: string
  facts: string
  evidence: { type: "audit_event" | "observability"; id: string }[]
  reason: string | null
  key: string
  now: Date
  decidedByHuman: boolean
}>

/**
 * 報告の要否の判定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。人が本人の
 * セッションで記録し、判定に使った事故の版が保存の時にも最新であることを同じバッチで確かめる。判定を変える版は
 * 理由を求め、前の版を残す。
 */
export class RecordIncidentJudgment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.judgmentsRepository.load(props.incident_id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "now", "decidedByHuman"]))
        ? { id: props.incident_id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const state = await this.deps.incidentsRepository.readState(props.incident_id)
    if (!state) return new NotFoundError("incident_not_found")
    const judgment = IncidentJudgmentEntity.change(
      latest,
      omitKeys(props, ["key", "now", "decidedByHuman"]),
      {
        now: props.now,
        decidedByHuman: props.decidedByHuman,
        status: state.incident.status,
        incidentRevision: state.revision,
        discoveredAt: state.incident.discovered_at,
      },
    )
    if (judgment instanceof ApplicationError) return judgment
    return this.deps.judgmentsRepository.save(judgment, props.key, [
      this.deps.incidentsRepository.requireRevision(props.incident_id, state.revision),
    ])
  }
}
