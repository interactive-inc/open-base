import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import type { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"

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
 * 労働者死傷病報告を出した記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。指す災害が
 * あり、取り消していないことを読んで確かめ、triggerも最初の版で同じ条件を確かめる。
 */
export class RecordAccidentReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AccidentReportChangeValue(omitKeys(props, ["key", "context"]))

    const loaded = await this.deps.reportsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const accidents = await this.deps.accidentsRepository.readStates(props.accident_ids)

    const context = {
      today: props.context.today,
      accidents,
    }

    const report = loaded.state
      ? loaded.state.change(command, context)
      : AccidentReportEntity.open(command, context)

    if (report instanceof ApplicationError) {
      return report
    }

    return this.deps.reportsRepository.save(report, props.key)
  }
}
