import { NotFoundError } from "@open-base/core/lib/errors"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PlanImpactService } from "@open-base/core/work/plan/domain/services/plan-impact.service"

const planImpactService = new PlanImpactService()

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
      return new NotFoundError("plan_phase_unavailable")
    }

    const graph = await this.phasesRepository.graph(phase.snapshot.project_id)
    const versions = new Map(graph.phases.map((item) => [item.snapshot.id, item]))

    const affected = planImpactService
      .listAffectedPlanPhases(
        graph.phases.map((item) => item.snapshot),
        props.phaseId,
      )
      .map((impact) => {
        const version = versions.get(impact.id)!
        const snapshot = version.snapshot
        const revision = version.revision

        return {
          ...impact,
          revision,
          name: snapshot.name,
          kind: snapshot.kind,
          assignee_id: snapshot.assignee_id,
          starts_on: snapshot.starts_on,
          ends_on: snapshot.ends_on,
          progress: snapshot.progress,
        }
      })

    return {
      phase: { id: props.phaseId, revision: phase.revision, status: phase.snapshot.status },
      affected,
      truncated: graph.truncated,
    }
  }
}
