import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { PlanPhaseDeletionService } from "@open-base/core/work/plan/domain/services/plan-phase-deletion.service"

const planPhaseDeletionService = new PlanPhaseDeletionService()

type Deps = Readonly<{
  phasesRepository: PlanPhaseRepository
  reportsRepository: PlanReportRepository

  /** 合成側が案件の公開操作から用意する。 */

  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、削除と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => WriteEffect
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 工程か節目を全ての版ごと消す。工程は改善のための記録なので、要らなくなった工程や誤って作った工程を取消ではなく削除でも
 * 片付けられる。読んだ最新の版を前提にし、子、後の工程、作業報告が残る工程は消さない。案件は予定か進行中に限り、削除と
 * 同じバッチで確かめる。消したことは監査に残す。
 */
export class DeletePlanPhase {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const phase = await this.deps.phasesRepository.latest(command.id)
    if (!phase) return new NotFoundError("plan_phase_unavailable")
    if (phase.revision !== command.expected_revision)
      return new ConflictError("plan_phase_revision_conflict")
    const projectId = phase.snapshot.project_id
    if (!(await this.deps.isOpenProject(projectId)))
      return new ConflictError("plan_project_unavailable")
    const check = async () =>
      planPhaseDeletionService.checkPlanPhaseDeletion(
        (await this.deps.phasesRepository.graph(projectId)).phases.map((item) => item.snapshot),
        command.id,
        await this.deps.reportsRepository.hasAny(command.id),
      )
    const refused = await check()
    if (refused) return refused
    const result = await this.deps.phasesRepository.delete(phase, [
      this.deps.requireOpenProject(projectId),
    ])
    if (result instanceof ApplicationError && result.code === "reference_unavailable")
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    if (result instanceof ApplicationError && result.code === "plan_phase_referenced")
      return (
        (await check()) ?? new ConflictError("plan_write_conflict", undefined, { cause: result })
      )
    return result
  }
}
