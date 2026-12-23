import { NotFoundError } from "@open-base/core/lib/errors"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{ phaseId: string }>

/**
 * 工程が遅れたときに影響を受ける工程を、同じ案件の最新の版から一覧する。遅れは後の工程と親の工程へ伝わり、取り消した
 * 工程は数えない。予定の日付は動かさない。
 */
export class ReadPlanImpact {
  private readonly phasesRepository

  constructor(c: Context) {
    this.phasesRepository = new PlanPhaseRepository(c)
    Object.freeze(this)
  }

  async execute(props: Props) {
    const phase = await this.phasesRepository.latest(props.phaseId)

    if (!phase) {
      return new NotFoundError("plan_phase_not_found")
    }

    const graph = await this.phasesRepository.graph(phase.version.project_id)

    return {
      phase: { id: props.phaseId, revision: phase.revision, status: phase.status },
      affected: graph.affectedByDelayOf(props.phaseId).map((impact) => ({
        id: impact.phase.id,
        distance: impact.distance,
        via: impact.via,
        relation: impact.relation,
        revision: impact.phase.revision,
        name: impact.phase.version.name,
        kind: impact.phase.version.kind,
        assignee_id: impact.phase.version.assignee_id,
        starts_on: impact.phase.version.starts_on,
        ends_on: impact.phase.version.ends_on,
        progress: impact.phase.version.progress,
      })),
      truncated: graph.truncated,
    }
  }
}
