import { expect, test } from "vitest"
import { PlanPhaseDeletionService } from "@open-base/core/work/plan/domain/services/plan-phase-deletion.service"

const planPhaseDeletionService = new PlanPhaseDeletionService()

const graph = [
  { id: "a", parent_id: null, depends_on: [] },
  { id: "b", parent_id: "a", depends_on: [] },
  { id: "c", parent_id: null, depends_on: ["a"] },
  { id: "d", parent_id: null, depends_on: [] },
]

test("子、後の工程、作業報告の残る工程は消さず、何も指されない工程だけを消す", () => {
  expect(planPhaseDeletionService.checkPlanPhaseDeletion(graph, "a", false)).toBe(
    "plan_phase_has_children",
  )
  expect(
    planPhaseDeletionService.checkPlanPhaseDeletion(
      graph.slice(0, 1).concat(graph.slice(2)),
      "a",
      false,
    ),
  ).toBe("plan_phase_has_dependents")
  expect(planPhaseDeletionService.checkPlanPhaseDeletion(graph, "d", true)).toBe(
    "plan_phase_has_reports",
  )
  expect(planPhaseDeletionService.checkPlanPhaseDeletion(graph, "d", false)).toBeNull()
  // 葉の工程と、後の工程から指されていない工程は消せる。
  expect(planPhaseDeletionService.checkPlanPhaseDeletion(graph, "b", false)).toBeNull()
  expect(planPhaseDeletionService.checkPlanPhaseDeletion(graph, "c", false)).toBeNull()
})
