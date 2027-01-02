import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"
import { expect, test } from "vitest"
import { DeletePlanPhase } from "@open-base/core/delivery/plan/application/delete-plan-phase"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"
import { PlanGraphValue } from "@open-base/core/delivery/plan/domain/values/plan-graph.value"

const projectId = crypto.randomUUID()
type PhaseFields = ConstructorParameters<typeof PlanPhaseChangeValue>[0]

const phaseFields: PhaseFields = {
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
}

const phaseOf = (fields: Partial<PhaseFields> = {}, depth = 1) =>
  new PlanPhaseEntity({
    version: new PlanPhaseChangeValue({ ...phaseFields, ...fields }),
    depth,
  })

const phase = phaseOf()

function fake(
  state: {
    latest?: PlanPhaseEntity | null
    others?: PlanPhaseEntity[]
    reports?: boolean
    result?: { id: string; deleted_revisions: number } | ConflictError
  } = {},
) {
  const deleted: PlanPhaseEntity[] = []
  const context = {
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      latest: async () => (state.latest === undefined ? phase : state.latest),
      graph: async () => new PlanGraphValue({ phases: [phase, ...(state.others ?? [])] }),
      delete: async (target: PlanPhaseEntity) => {
        deleted.push(target)
        return state.result ?? { id: target.id, deleted_revisions: target.revision }
      },
    }),
    reportsRepository: repositoryFake(PlanReportRepository, {
      hasAny: async () => state.reports ?? false,
    }),
  }
  return { context, deleted }
}

const command = { id: phase.id, expected_revision: 2 }

test("読んだ最新の版の工程を消し、無い工程、古い版、読んだ後の変更では消さない", async () => {
  const ok = fake()
  expect(await new DeletePlanPhase(unitContext, ok.context).execute(command)).toEqual({
    id: phase.id,
    deleted_revisions: 2,
  })
  expect(ok.deleted).toEqual([phase])
  const missing = fake({ latest: null })
  expect(await new DeletePlanPhase(unitContext, missing.context).execute(command)).toMatchObject({
    constructor: NotFoundError,
    code: "plan_phase_not_found",
  })
  const stale = fake()
  expect(
    await new DeletePlanPhase(unitContext, stale.context).execute({
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_revision_conflict" })
  const raced = fake({ result: new ConflictError("reference_unavailable") })
  expect(await new DeletePlanPhase(unitContext, raced.context).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_write_conflict",
  })
  for (const item of [stale, missing]) {
    expect(item.deleted).toEqual([])
  }
})

test("子、後の工程、作業報告の残る工程は消さない", async () => {
  const other = crypto.randomUUID()
  const child = fake({ others: [phaseOf({ id: other, parent_id: phase.id }, 2)] })
  expect(await new DeletePlanPhase(unitContext, child.context).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_has_children",
  })
  const dependent = fake({ others: [phaseOf({ id: other, depends_on: [phase.id] })] })
  expect(await new DeletePlanPhase(unitContext, dependent.context).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_has_dependents",
  })
  const reported = fake({ reports: true })
  expect(await new DeletePlanPhase(unitContext, reported.context).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_has_reports",
  })
  for (const item of [child, dependent, reported]) {
    expect(item.deleted).toEqual([])
  }
  // 読んだ後に足された参照を trigger が拒否したら、読み直して理由を返す。
  const raced = fake({ result: new ConflictError("plan_phase_referenced") })
  expect(await new DeletePlanPhase(unitContext, raced.context).execute(command)).toMatchObject({
    constructor: ConflictError,
    code: "plan_write_conflict",
  })
})
