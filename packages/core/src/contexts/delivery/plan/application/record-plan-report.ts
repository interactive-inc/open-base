import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"
import type { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PlanReportChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-report-change.value"
import { PlanReportEntity } from "@open-base/core/delivery/plan/domain/entities/plan-report.entity"

type Deps = Readonly<{
  reportsRepository: PlanReportRepository
  phasesRepository: PlanPhaseRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  phase_id: string
  reported_on: string
  minutes: number
  work: string
  issues: string
  action: "void" | "record" | "correct"
  reason: string
  key: string
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  /** 工程の案件が予定か進行中か。工程が無ければ false。 */
  isProjectOpen: boolean
}>

/**
 * 作業報告の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。記録は工程の今の担当者が今日まで
 * の日について、同じ工程と日に一件だけ行う。訂正と取消は報告した本人だけが行う。訂正で別の工程へ移すときは、記録と同じく
 * 移す先の担当と同じ日の重複を確かめる。案件は予定か進行中に限る。報告の時間は案件の工数に足さない。
 */
export class RecordPlanReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PlanReportChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      phase_id: props.phase_id,
      reported_on: props.reported_on,
      minutes: props.minutes,
      work: props.work,
      issues: props.issues,
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.reportsRepository.load(props.id, props.key, props.employeeId)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (props.expected_revision > 0 && !loaded.latest) {
      return new ConflictError("plan_report_revision_conflict")
    }

    const phase = await this.deps.phasesRepository.latest(props.phase_id)

    if (!phase) {
      return new ConflictError("plan_phase_unavailable")
    }

    const reporting = { employeeId: props.employeeId, today: props.today, phase }

    const report = loaded.latest
      ? loaded.latest.change(command, reporting)
      : PlanReportEntity.open(command, reporting)

    if (report instanceof ApplicationError) {
      return report
    }

    if (!props.isProjectOpen) {
      return new ConflictError("plan_project_unavailable")
    }

    if (
      loaded.latest?.version.phase_id !== props.phase_id &&
      (await this.deps.reportsRepository.hasRecorded(
        props.phase_id,
        props.employeeId,
        props.reported_on,
      ))
    ) {
      return new ConflictError("plan_report_duplicate")
    }

    const result = await this.deps.reportsRepository.save(report, props.key)

    if (result instanceof ApplicationError && result.code === "catalog_write_conflict") {
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    }

    return result
  }
}
