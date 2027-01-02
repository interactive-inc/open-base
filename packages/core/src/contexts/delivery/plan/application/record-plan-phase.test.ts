import { ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import { expect, test } from "vitest"
import { RecordPlanPhase } from "@open-base/core/delivery/plan/application/record-plan-phase"
import { PlanGraphValue } from "@open-base/core/delivery/plan/domain/values/plan-graph.value"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

type Fields = ConstructorParameters<typeof PlanPhaseChangeValue>[0]

const projectId = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const command: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  project_id: projectId,
  parent_id: null,
  kind: "phase",
  name: "Build",
  description: "",
  assignee_id: employeeId,
  starts_on: "2027-04-01",
  ends_on: "2027-04-30",
  depends_on: [],
  progress: "not_started",
  action: "register",
  reason: "Plan",
}
/** 案件にある、担当者を置かない別の工程。 */
const phaseOf = (fields: Partial<Fields> = {}, depth = 1) =>
  new PlanPhaseEntity({
    version: new PlanPhaseChangeValue({
      ...command,
      id: crypto.randomUUID(),
      assignee_id: null,
      ...fields,
    }),
    depth,
  })

const graphOf = (...phases: PlanPhaseEntity[]) => new PlanGraphValue({ phases })

type SaveResult = { id: string; revision: number } | ConflictError

function fake(
  state: {
    graph?: PlanGraphValue
    after?: PlanGraphValue
    latest?: PlanPhaseEntity | null
    replay?: PlanPhaseEntity
    result?: SaveResult
  } = {},
) {
  const saved: PlanPhaseEntity[] = []
  let reads = 0
  const graph = state.graph ?? graphOf()
  const context = {
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      graph: async () => (reads++ === 0 ? graph : (state.after ?? graph)),
      save: async (phase: PlanPhaseEntity) => {
        saved.push(phase)
        return state.result ?? { id: phase.id, revision: phase.revision }
      },
    }),
  }
  return { context, saved }
}

test("締めた案件には書き込まない", async () => {
  const closed = fake()
  expect(
    await new RecordPlanPhase(unitContext, closed.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_project_unavailable" })
  expect(closed.saved).toEqual([])
  const ok = fake()
  expect(
    await new RecordPlanPhase(unitContext, ok.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(ok.saved).toHaveLength(1)
})

test("新しく前に置く工程は同じ案件の有効な工程に限り、循環する依存を保存しない", async () => {
  const first = phaseOf()
  const cancelled = phaseOf({ expected_revision: 1, action: "cancel" })
  const dependsOnSelf = phaseOf({ depends_on: [command.id] })
  const graph = graphOf(first, cancelled, dependsOnSelf)
  for (const dependency of [cancelled.id, crypto.randomUUID()]) {
    const { context, saved } = fake({ graph })
    expect(
      await new RecordPlanPhase(unitContext, context).execute({
        ...command,
        depends_on: [dependency],
        key: crypto.randomUUID(),
        isAssigneeActive: true,
        isProjectOpen: true,
      }),
    ).toMatchObject({ constructor: ConflictError, code: "plan_dependency_unavailable" })
    expect(saved).toEqual([])
  }
  const cycle = fake({ graph })
  expect(
    await new RecordPlanPhase(unitContext, cycle.context).execute({
      ...command,
      depends_on: [dependsOnSelf.id],
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_dependency_cycle" })
  const fine = fake({ graph })
  expect(
    await new RecordPlanPhase(unitContext, fine.context).execute({
      ...command,
      depends_on: [first.id],
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toEqual({ id: command.id, revision: 1 })
})

test("保存の競合は、読み直した依存で循環なら循環として、そうでなければ競合として返す", async () => {
  const other = phaseOf()
  const before = graphOf(other)
  const after = graphOf(phaseOf({ id: other.id, depends_on: [command.id] }))
  const input = { ...command, depends_on: [other.id] }
  const cycle = fake({ graph: before, after, result: new ConflictError("catalog_write_conflict") })
  expect(
    await new RecordPlanPhase(unitContext, cycle.context).execute({
      ...input,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_dependency_cycle" })
  const conflict = fake({ graph: before, result: new ConflictError("catalog_write_conflict") })
  expect(
    await new RecordPlanPhase(unitContext, conflict.context).execute({
      ...input,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_write_conflict" })
})

test("上限、子の残る取消、在籍しない担当者、冪等キーの再利用を拒否する", async () => {
  const full = fake({ graph: graphOf(...Array.from({ length: 301 }, () => phaseOf())) })
  expect(
    await new RecordPlanPhase(unitContext, full.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_limit" })
  const previous = new PlanPhaseEntity({ version: new PlanPhaseChangeValue(command), depth: 1 })
  const child = phaseOf({ parent_id: command.id }, 2)
  const busy = fake({
    latest: previous,
    graph: graphOf(child),
  })
  expect(
    await new RecordPlanPhase(unitContext, busy.context).execute({
      ...command,
      expected_revision: 1,
      action: "cancel",
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_has_children" })
  const absent = fake()
  expect(
    await new RecordPlanPhase(unitContext, absent.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: false,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_assignee_unavailable" })
  // 再送は、その後に締めた案件でも保存済みの版を返す。
  const replay = fake({ replay: previous })
  expect(
    await new RecordPlanPhase(unitContext, replay.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: false,
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordPlanPhase(unitContext, replay.context).execute({
      ...command,
      name: "Other",
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
})
