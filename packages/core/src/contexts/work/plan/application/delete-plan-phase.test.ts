import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { expect, test } from "vitest"
import { DeletePlanPhase } from "@open-base/core/work/plan/application/delete-plan-phase"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

type PlanPhaseVersion = Readonly<{
  revision: number
  snapshot: PlanPhaseSnapshot
}>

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
const open = fakeWriteEffect({ name: "open" })

function fake(
  state: {
    latest?: PlanPhaseVersion | null
    others?: PlanPhaseSnapshot[]
    reports?: boolean
    open?: boolean
    result?: { id: string; deleted_revisions: number } | ConflictError
  } = {},
) {
  const deleted: Array<{ phase: PlanPhaseVersion; references: readonly unknown[] }> = []
  const context = {
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      latest: async () =>
        state.latest === undefined ? { revision: 2, snapshot: phase } : state.latest,
      graph: async () => ({
        phases: [phase, ...(state.others ?? [])].map((snapshot) => ({ revision: 1, snapshot })),
        truncated: false,
      }),
      delete: async (target: PlanPhaseVersion, references: readonly object[]) => {
        deleted.push({ phase: target, references })
        return state.result ?? { id: target.snapshot.id, deleted_revisions: target.revision }
      },
    }),
    reportsRepository: repositoryFake(PlanReportRepository, {
      hasAny: async () => state.reports ?? false,
    }),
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
  expect(
    await new DeletePlanPhase(unitContext, { ...ok.context, ...ok.preparation }).execute(command),
  ).toEqual({
    id: phase.id,
    deleted_revisions: 2,
  })
  expect(ok.deleted[0]!.references).toEqual([open])
  const missing = fake({ latest: null })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...missing.context,
      ...missing.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: NotFoundError, code: "plan_phase_unavailable" })
  const stale = fake()
  expect(
    await new DeletePlanPhase(unitContext, {
      ...stale.context,
      ...stale.preparation,
    }).execute({
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_revision_conflict" })
  const closed = fake({ open: false })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...closed.context,
      ...closed.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_project_unavailable" })
  const raced = fake({ result: new ConflictError("reference_unavailable") })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...raced.context,
      ...raced.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_write_conflict" })
  for (const item of [stale, closed, missing]) expect(item.deleted).toEqual([])
})

test("子、後の工程、作業報告の残る工程は消さない", async () => {
  const other = { ...phase, id: crypto.randomUUID(), depth: 2 }
  const child = fake({ others: [{ ...other, parent_id: phase.id }] })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...child.context,
      ...child.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_has_children" })
  const dependent = fake({ others: [{ ...other, depth: 1, depends_on: [phase.id] }] })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...dependent.context,
      ...dependent.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_has_dependents" })
  const reported = fake({ reports: true })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...reported.context,
      ...reported.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_has_reports" })
  for (const item of [child, dependent, reported]) expect(item.deleted).toEqual([])
  // 読んだ後に足された参照を trigger が拒否したら、読み直して理由を返す。
  const raced = fake({ result: new ConflictError("plan_phase_referenced") })
  expect(
    await new DeletePlanPhase(unitContext, {
      ...raced.context,
      ...raced.preparation,
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "plan_write_conflict" })
})
