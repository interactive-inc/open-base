import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PlanPhaseDeletionService } from "@open-base/core/work/plan/domain/services/plan-phase-deletion.service"

const planPhaseDeletionService = new PlanPhaseDeletionService()

type Deps = Readonly<{
  phasesRepository: PlanPhaseRepository
  reportsRepository: PlanReportRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 工程か節目を全ての版ごと消す。工程は改善のための記録なので、要らなくなった工程や誤って作った工程を取消ではなく削除でも
 * 片付けられる。読んだ最新の版を前提にし、子、後の工程、作業報告が残る工程は消さない。締めた案件の
 * 工程も消せる。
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

    if (!phase) {
      return new NotFoundError("plan_phase_unavailable")
    }

    if (phase.revision !== command.expected_revision) {
      return new ConflictError("plan_phase_revision_conflict")
    }

    const projectId = phase.snapshot.project_id

    const check = async () =>
      planPhaseDeletionService.checkPlanPhaseDeletion(
        (await this.deps.phasesRepository.graph(projectId)).phases.map((item) => item.snapshot),
        command.id,
        await this.deps.reportsRepository.hasAny(command.id),
      )

    const refused = await check()

    if (refused) {
      return refused
    }

    const result = await this.deps.phasesRepository.delete(phase)

    if (result instanceof ApplicationError && result.code === "reference_unavailable") {
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "plan_phase_referenced") {
      return (
        (await check()) ?? new ConflictError("plan_write_conflict", undefined, { cause: result })
      )
    }

    return result
  }
}
