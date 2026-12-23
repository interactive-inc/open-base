import {
  PlanDependencyCycleService,
  type PlanDependencyNode,
} from "@open-base/core/work/plan/domain/services/plan-dependency-cycle.service"

const planDependencyCycleService = new PlanDependencyCycleService()

export const cycles = (
  graph: Readonly<{ phases: ReadonlyArray<Readonly<{ snapshot: PlanDependencyNode }>> }>,
  command: PlanDependencyNode,
) =>
  planDependencyCycleService.createsPlanDependencyCycle(
    graph.phases.map((phase) => phase.snapshot),
    command,
  )
