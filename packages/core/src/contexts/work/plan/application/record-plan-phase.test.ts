import { ConflictError } from "@open-base/core/lib/errors"
import type { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import { expect, test } from "vitest"
import { RecordPlanPhase } from "@open-base/core/work/plan/application/record-plan-phase"
import type {
  PlanPhaseEntity,
  PlanPhaseSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

type PlanPhaseVersion = Readonly<{
  revision: number
  snapshot: PlanPhaseSnapshot
}>

type PlanPhaseGraph = Readonly<{
  phases: readonly PlanPhaseVersion[]
  truncated: boolean
}>

const projectId = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const command: Readonly<PlanPhaseChangeValue> = {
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
const snapshot = (extra: Partial<PlanPhaseSnapshot> = {}): PlanPhaseSnapshot => ({
  ...command,
  id: crypto.randomUUID(),
  assignee_id: null,
  depth: 1,
  status: "active",
  ...extra,
})

type SaveResult = { id: string; revision: number } | ConflictError

function fake(
  state: {
    graph?: PlanPhaseGraph
    after?: PlanPhaseGraph
    latest?: PlanPhaseSnapshot | null
    replay?: { snapshot: PlanPhaseSnapshot; revision: number }
    result?: SaveResult
  } = {},
) {
  const saved: PlanPhaseEntity[] = []
  let reads = 0
  const graph = state.graph ?? { phases: [], truncated: false }
  const context = {
    phasesRepository: repositoryFake(PlanPhaseRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      graph: async () => (reads++ === 0 ? graph : (state.after ?? graph)),
      save: async (phase: PlanPhaseEntity) => {
        saved.push(phase)
        return state.result ?? { id: phase.id, revision: phase.baseRevision + 1 }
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
  const first = snapshot()
  const cancelled = snapshot({ status: "cancelled", action: "cancel" })
  const dependsOnSelf = snapshot({ depends_on: [command.id] })
  const graph = {
    phases: [first, cancelled, dependsOnSelf].map((s) => ({ revision: 1, snapshot: s })),
    truncated: false,
  }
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
  const other = snapshot()
  const before = { phases: [{ revision: 1, snapshot: other }], truncated: false }
  const after = {
    phases: [{ revision: 2, snapshot: { ...other, depends_on: [command.id] } }],
    truncated: false,
  }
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
  const full = fake({ graph: { phases: [], truncated: true } })
  expect(
    await new RecordPlanPhase(unitContext, full.context).execute({
      ...command,
      key: crypto.randomUUID(),
      isAssigneeActive: true,
      isProjectOpen: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_limit" })
  const previous = { ...command, depth: 1, status: "active" as const }
  const child = snapshot({ parent_id: command.id, depth: 2 })
  const busy = fake({
    latest: previous,
    graph: { phases: [{ revision: 1, snapshot: child }], truncated: false },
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
  const replay = fake({ replay: { snapshot: previous, revision: 1 } })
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
