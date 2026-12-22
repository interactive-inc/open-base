import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { PlanReportEntity } from "@open-base/core/work/plan/domain/entities/plan-report.entity"

type Deps = Readonly<{
  reportsRepository: PlanReportRepository
  phasesRepository: PlanPhaseRepository
}> &
  PlanReportReferences<WriteEffect>

/** 合成側が記録する人と案件の公開操作から用意する。 */
export type PlanReportReferences<Effect extends object> = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、保存と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => Effect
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
}>

/**
 * 作業報告の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。記録は工程の今の担当者が今日まで
 * の日について、同じ工程と日に一件だけ行う。訂正と取消は報告した本人だけが行う。訂正で別の工程へ移すときは、記録と同じく
 * 移す先の担当と同じ日の重複を確かめる。案件は予定か進行中に限り、担当と案件の状態を保存と同じバッチで確かめる。報告の
 * 時間は案件の工数に足さない。
 */
export class RecordPlanReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.reportsRepository.load(props.id, props.key, this.deps.employeeId)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["project_id", "reporter_id", "status"])

      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (props.expected_revision > 0 && !latest) {
      return new ConflictError("plan_report_revision_conflict")
    }

    const phase = await this.deps.phasesRepository.latest(props.phase_id)

    if (!phase) {
      return new ConflictError("plan_phase_unavailable")
    }

    const report = PlanReportEntity.change(latest, omitKeys(props, ["key"]), {
      employeeId: this.deps.employeeId,
      today: this.deps.today,
      phase: phase.snapshot,
    })

    if (report instanceof ApplicationError) {
      return report
    }

    const projectId = report.projectId

    if (!(await this.deps.isOpenProject(projectId))) {
      return new ConflictError("plan_project_unavailable")
    }

    const references = [this.deps.requireOpenProject(projectId)]

    if (!latest || latest.phase_id !== props.phase_id) {
      if (
        await this.deps.reportsRepository.hasRecorded(
          props.phase_id,
          this.deps.employeeId,
          props.reported_on,
        )
      ) {
        return new ConflictError("plan_report_duplicate")
      }

      references.push(
        this.deps.phasesRepository.requireAssigned(props.phase_id, this.deps.employeeId),
      )
    }

    const result = await this.deps.reportsRepository.save(report, props.key, references)

    if (result instanceof ApplicationError && result.code === "reference_unavailable") {
      return new ConflictError("plan_report_reference_changed", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_write_conflict") {
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    }

    return result
  }
}
