import { expect, test } from "vitest"
import { deletePlanPhase } from "@open-base/core/work/plan/application/delete-plan-phase"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import type { PlanPhaseVersion } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

const projectId = crypto.randomUUID()
const phase: PlanPhaseSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  project_id: projectId,
  parent_id: null,
  kind: "phase",
  name: "Design",
  description: "",
  assignee_id: null,
  starts_on: "2027-04-01",
  ends_on: "2027-04-30",
  depends_on: [],
  progress: "not_started",
  action: "revise",
  reason: "Replan",
  depth: 1,
  status: "active",
}
const open = { name: "open" } as unknown as D1PreparedStatement

function fake(
  state: {
    latest?: PlanPhaseVersion | null
    others?: PlanPhaseSnapshot[]
    reports?: boolean
    open?: boolean
    result?:
      | { id: string; deleted_revisions: number }
      | "reference_unavailable"
      | "plan_phase_referenced"
  } = {},
) {
  const deleted: Array<{ phase: PlanPhaseVersion; references: readonly unknown[] }> = []
  const context = {
    phases: {
      latest: async () =>
        state.latest === undefined ? { revision: 2, snapshot: phase } : state.latest,
      graph: async () => ({
        phases: [phase, ...(state.others ?? [])].map((snapshot) => ({ revision: 1, snapshot })),
        truncated: false,
      }),
      delete: async (target: PlanPhaseVersion, references: readonly D1PreparedStatement[]) => {
        deleted.push({ phase: target, references })
        return state.result ?? { id: target.snapshot.id, deleted_revisions: target.revision }
      },
    },
    reports: { hasAny: async () => state.reports ?? false },
  }
  const preparation = {
    isOpenProject: async () => state.open ?? true,
    requireOpenProject: () => open,
  }
  return { context, preparation, deleted }
}

const command = { id: phase.id, expected_revision: 2 }

test("読んだ最新の版の工程を、案件が開いていることを同じバッチで確かめて消す", async () => {
  const ok = fake()
  expect(await deletePlanPhase(ok.context, command, ok.preparation)).toEqual({
    id: phase.id,
    deleted_revisions: 2,
  })
  expect(ok.deleted[0]!.references).toEqual([open])
  const missing = fake({ latest: null })
  expect(await deletePlanPhase(missing.context, command, missing.preparation)).toBe(
    "plan_phase_unavailable",
  )
  const stale = fake()
  expect(
    await deletePlanPhase(stale.context, { ...command, expected_revision: 1 }, stale.preparation),
  ).toBe("plan_phase_revision_conflict")
  const closed = fake({ open: false })
  expect(await deletePlanPhase(closed.context, command, closed.preparation)).toBe(
    "plan_project_unavailable",
  )
  const raced = fake({ result: "reference_unavailable" })
  expect(await deletePlanPhase(raced.context, command, raced.preparation)).toBe(
    "plan_write_conflict",
  )
  for (const item of [stale, closed, missing]) expect(item.deleted).toEqual([])
})

test("子、後の工程、作業報告の残る工程は消さない", async () => {
  const other = { ...phase, id: crypto.randomUUID(), depth: 2 }
  const child = fake({ others: [{ ...other, parent_id: phase.id }] })
  expect(await deletePlanPhase(child.context, command, child.preparation)).toBe(
    "plan_phase_has_children",
  )
  const dependent = fake({ others: [{ ...other, depth: 1, depends_on: [phase.id] }] })
  expect(await deletePlanPhase(dependent.context, command, dependent.preparation)).toBe(
    "plan_phase_has_dependents",
  )
  const reported = fake({ reports: true })
  expect(await deletePlanPhase(reported.context, command, reported.preparation)).toBe(
    "plan_phase_has_reports",
  )
  for (const item of [child, dependent, reported]) expect(item.deleted).toEqual([])
  // 読んだ後に足された参照を trigger が拒否したら、読み直して理由を返す。
  const raced = fake({ result: "plan_phase_referenced" })
  expect(await deletePlanPhase(raced.context, command, raced.preparation)).toBe(
    "plan_write_conflict",
  )
})
