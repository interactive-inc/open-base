import { expect, test } from "vitest"
import {
  PlanImpactService,
  type PlanImpactNode,
} from "@open-base/core/work/plan/domain/services/plan-impact.service"

const planImpactService = new PlanImpactService()

const node = (id: string, extra: Partial<PlanImpactNode> = {}): PlanImpactNode => ({
  id,
  parent_id: null,
  depends_on: [],
  status: "active",
  starts_on: "2027-04-01",
  ...extra,
})

test("遅れは後の工程と親の工程へ近い順に伝わり、取り消した工程を通らない", () => {
  const phases = [
    node("design"),
    node("screens", { parent_id: "design" }),
    node("build", { depends_on: ["design"], starts_on: "2027-05-01" }),
    node("review", { depends_on: ["design"], starts_on: "2027-04-20" }),
    node("dropped", { depends_on: ["design"], status: "cancelled" }),
    node("after-dropped", { depends_on: ["dropped"] }),
    node("launch", { depends_on: ["build", "review"] }),
  ]
  expect(planImpactService.listAffectedPlanPhases(phases, "screens")).toEqual([
    { id: "design", distance: 1, via: "screens", relation: "parent" },
    { id: "review", distance: 2, via: "design", relation: "dependency" },
    { id: "build", distance: 2, via: "design", relation: "dependency" },
    { id: "launch", distance: 3, via: "build", relation: "dependency" },
  ])
  // 親が遅れても子の工程には伝えない。
  expect(
    planImpactService.listAffectedPlanPhases(phases, "design").map((item) => item.id),
  ).not.toContain("screens")
  expect(planImpactService.listAffectedPlanPhases(phases, "dropped")).toEqual([])
  expect(planImpactService.listAffectedPlanPhases(phases, "missing")).toEqual([])
})
