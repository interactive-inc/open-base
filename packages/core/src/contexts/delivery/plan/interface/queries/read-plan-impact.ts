import { PlanScheduleValue } from "@open-base/core/delivery/plan/domain/values/plan-schedule.value"
import { NotFoundError } from "@open-base/core/lib/errors"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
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

    const current = new Map(graph.phases.map((item) => [item.id, item]))
    const source = current.get(props.phaseId)

    if (!source) {
      return new NotFoundError("plan_phase_not_found")
    }

    return {
      phase: { id: props.phaseId, revision: source.revision, status: source.status },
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
        constraints: impact.phase.version.depends_on.flatMap((id) => {
          const previous = current.get(id)

          if (!previous || previous.status !== "active") {
            return []
          }

          const rule = impact.phase.version.dependency_rules?.find((item) => item.phase_id === id)
          const relation = rule?.relation ?? "finish_start"
          const lag = rule?.lag_days ?? 0
          const schedule = new PlanScheduleValue(impact.phase.version)

          return [
            {
              phase_id: id,
              revision: previous.revision,
              relation,
              lag_days: lag,
              slack_days: schedule.slackFrom(
                new PlanScheduleValue(previous.version),
                relation,
                lag,
              ),
            },
          ]
        }),
      })),
      truncated: graph.truncated,
    }
  }
}
