import { listAffectedPlanPhases } from "@open-base/core/work/plan/domain/policies/plan-impact.policy"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

type Context = Readonly<{ phases: Pick<PlanPhaseRepository, "latest" | "graph"> }>

/**
 * 工程が遅れたときに影響を受ける工程を、同じ案件の最新の版から一覧する。遅れは後の工程と親の工程へ伝わり、取り消した
 * 工程は数えない。予定の日付は動かさない。
 */
export async function readPlanImpact(c: Context, phaseId: string) {
  const phase = await c.phases.latest(phaseId)
  if (!phase) return "plan_phase_unavailable"
  const graph = await c.phases.graph(phase.snapshot.project_id)
  const versions = new Map(graph.phases.map((item) => [item.snapshot.id, item]))
  const affected = listAffectedPlanPhases(
    graph.phases.map((item) => item.snapshot),
    phaseId,
  ).map((impact) => {
    const { snapshot, revision } = versions.get(impact.id)!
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
    phase: { id: phaseId, revision: phase.revision, status: phase.snapshot.status },
    affected,
    truncated: graph.truncated,
  }
}
