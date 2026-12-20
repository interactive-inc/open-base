import { expect, test } from "vitest"
import {
  savePlanPhase,
  type PlanPhasePreparation,
} from "@open-base/core/work/plan/application/save-plan-phase"
import type {
  PlanPhaseEntity,
  PlanPhaseSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import type { PlanPhaseCommand } from "@open-base/core/work/plan/domain/plan-command"
import type { PlanPhaseGraph } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

const projectId = crypto.randomUUID()
const employeeId = crypto.randomUUID()
const command: PlanPhaseCommand = {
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
const open = {} as D1PreparedStatement

type SaveResult =
  | { id: string; revision: number }
  | "catalog_write_conflict"
  | "reference_unavailable"

function fake(
  state: {
    graph?: PlanPhaseGraph
    after?: PlanPhaseGraph
    latest?: PlanPhaseSnapshot | null
    replay?: { snapshot: PlanPhaseSnapshot; revision: number }
    open?: boolean
    employees?: boolean
    result?: SaveResult
  } = {},
) {
  const saved: Array<{ phase: PlanPhaseEntity; references: readonly unknown[] }> = []
  const checked: string[][] = []
  let reads = 0
  const graph = state.graph ?? { phases: [], truncated: false }
  const context = {
    phases: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      graph: async () => (reads++ === 0 ? graph : (state.after ?? graph)),
      save: async (
        phase: PlanPhaseEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ phase, references })
        return (
          state.result ?? { id: phase.snapshot.id, revision: phase.snapshot.expected_revision + 1 }
        )
      },
    },
  }
  const preparation: PlanPhasePreparation = {
    areActiveEmployees: async (ids) => {
      checked.push([...ids])
      return state.employees ?? true
    },
    isOpenProject: async () => state.open ?? true,
    requireOpenProject: () => open,
  }
  return { context, preparation, saved, checked }
}

test("締めた案件には書き込まず、保存には案件が開いていることを確かめる文を並べる", async () => {
  const closed = fake({ open: false })
  expect(
    await savePlanPhase(closed.context, command, crypto.randomUUID(), closed.preparation),
  ).toBe("plan_project_unavailable")
  expect(closed.saved).toEqual([])
  const ok = fake()
  expect(await savePlanPhase(ok.context, command, crypto.randomUUID(), ok.preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(ok.saved[0]!.references).toEqual([open])
  expect(ok.checked).toEqual([[employeeId]])
  const raced = fake({ result: "reference_unavailable" })
  expect(await savePlanPhase(raced.context, command, crypto.randomUUID(), raced.preparation)).toBe(
    "plan_project_unavailable",
  )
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
    const { context, preparation, saved } = fake({ graph })
    expect(
      await savePlanPhase(
        context,
        { ...command, depends_on: [dependency] },
        crypto.randomUUID(),
        preparation,
      ),
    ).toBe("plan_dependency_unavailable")
    expect(saved).toEqual([])
  }
  const cycle = fake({ graph })
  expect(
    await savePlanPhase(
      cycle.context,
      { ...command, depends_on: [dependsOnSelf.id] },
      crypto.randomUUID(),
      cycle.preparation,
    ),
  ).toBe("plan_dependency_cycle")
  const fine = fake({ graph })
  expect(
    await savePlanPhase(
      fine.context,
      { ...command, depends_on: [first.id] },
      crypto.randomUUID(),
      fine.preparation,
    ),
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
  const cycle = fake({ graph: before, after, result: "catalog_write_conflict" })
  expect(await savePlanPhase(cycle.context, input, crypto.randomUUID(), cycle.preparation)).toBe(
    "plan_dependency_cycle",
  )
  const conflict = fake({ graph: before, result: "catalog_write_conflict" })
  expect(
    await savePlanPhase(conflict.context, input, crypto.randomUUID(), conflict.preparation),
  ).toBe("plan_write_conflict")
})

test("上限、子の残る取消、在籍しない担当者、冪等キーの再利用を拒否する", async () => {
  const full = fake({ graph: { phases: [], truncated: true } })
  expect(await savePlanPhase(full.context, command, crypto.randomUUID(), full.preparation)).toBe(
    "plan_phase_limit",
  )
  const previous = { ...command, depth: 1, status: "active" as const }
  const child = snapshot({ parent_id: command.id, depth: 2 })
  const busy = fake({
    latest: previous,
    graph: { phases: [{ revision: 1, snapshot: child }], truncated: false },
  })
  expect(
    await savePlanPhase(
      busy.context,
      { ...command, expected_revision: 1, action: "cancel" },
      crypto.randomUUID(),
      busy.preparation,
    ),
  ).toBe("plan_phase_has_children")
  const absent = fake({ employees: false })
  expect(
    await savePlanPhase(absent.context, command, crypto.randomUUID(), absent.preparation),
  ).toBe("plan_assignee_unavailable")
  const replay = fake({ replay: { snapshot: previous, revision: 1 } })
  expect(
    await savePlanPhase(replay.context, command, crypto.randomUUID(), replay.preparation),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await savePlanPhase(
      replay.context,
      { ...command, name: "Other" },
      crypto.randomUUID(),
      replay.preparation,
    ),
  ).toBe("idempotency_key_reused")
})
