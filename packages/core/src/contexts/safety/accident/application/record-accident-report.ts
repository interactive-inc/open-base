import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import type { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"

type Deps = Readonly<{
  accidentsRepository: AccidentRepository
  reportsRepository: AccidentReportRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "without_delay" | "quarterly"
  accident_ids: string[]
  quarter: { year: number; quarter: number } | null
  submitted_on: string
  reference: string
  document: { attachment_id: string; sha256: string } | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
  key: string
  context: Readonly<{ today: string }>
}>

/**
 * 労働者死傷病報告を出した記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。指す災害の
 * 読んだ版と報告の記録の版が、保存の時にも最新であることを同じバッチで確かめる。
 */
export class RecordAccidentReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.reportsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const accidents = await this.deps.accidentsRepository.readStates(props.accident_ids)
    const report = AccidentReportEntity.change(
      state?.report ?? null,
      omitKeys(props, ["key", "context"]),
      {
        today: props.context.today,
        accidents: accidents.map((entry) => entry.accident),
      },
    )
    if (report instanceof ApplicationError) return report
    const references = accidents.map((entry) =>
      this.deps.accidentsRepository.requireRevision(entry.accident.id, entry.revision),
    )
    if (state)
      references.push(this.deps.reportsRepository.requireRevision(props.id, state.revision))
    return this.deps.reportsRepository.save(report, props.key, references)
  }
}
