import { expect, test } from "vitest"
import {
  saveObjective,
  type ObjectivePreparation,
} from "@open-base/core/goal/objective/application/save-objective"
import type {
  ObjectiveEntity,
  ObjectiveSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveCommand } from "@open-base/core/goal/objective/domain/objective-command"
import type { ObjectiveAncestor } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

const employeeId = crypto.randomUUID()
const unit = crypto.randomUUID()
const parentId = crypto.randomUUID()
const command: ObjectiveCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  level: "organization",
  title: "Raise the retention rate",
  description: "Keep people for three years",
  organization_id: unit,
  owner_id: employeeId,
  starts_on: "2027-04-01",
  ends_on: "2028-03-31",
  parent: { id: parentId, revision: 2 },
  visibility: { organization: true, viewer_ids: [] },
  action: "register",
  reason: "Annual plan",
}
const company: ObjectiveSnapshot = {
  ...command,
  id: parentId,
  expected_revision: 1,
  level: "company",
  owner_id: crypto.randomUUID(),
  parent: null,
  visibility: { organization: false, viewer_ids: [employeeId] },
  action: "amend",
  created_by: crypto.randomUUID(),
  status: "active",
}
const visible = {} as D1PreparedStatement
const unchanged = {} as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: ObjectiveSnapshot; revision: number }
  chain?: ObjectiveAncestor[]
  organization?: boolean
  employees?: boolean
}) {
  const saved: Array<{ objective: ObjectiveEntity; references: readonly unknown[] }> = []
  const checked: string[][] = []
  const context = {
    objectives: {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      ancestors: async () => state.chain ?? [{ revision: 2, snapshot: company }],
      requireVisible: () => visible,
      requireUnchanged: () => unchanged,
      save: async (
        objective: ObjectiveEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ objective, references })
        return { id: objective.snapshot.id, revision: objective.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: ObjectivePreparation = {
    viewer: { employeeId, organizationUnitId: unit },
    isActiveOrganization: async () => state.organization ?? true,
    areActiveEmployees: async (ids) => {
      checked.push([...ids])
      return state.employees ?? true
    },
  }
  return { context, preparation, saved, checked }
}

test("登録は組織と責任者を確かめ、上位の目標の閲覧とたどった版を同じバッチに並べる", async () => {
  const { context, preparation, saved, checked } = fake({})
  expect(await saveObjective(context, command, "key", preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(checked).toEqual([[employeeId]])
  expect(saved[0]?.references).toEqual([visible, unchanged])
  expect(saved[0]?.objective.snapshot.created_by).toBe(employeeId)
})

test("無い組織、在籍しない責任者、閲覧できないか古い上位の目標は保存しない", async () => {
  const closed = fake({ organization: false })
  expect(await saveObjective(closed.context, command, "key", closed.preparation)).toBe(
    "objective_organization_unavailable",
  )
  const absent = fake({ employees: false })
  expect(await saveObjective(absent.context, command, "key", absent.preparation)).toBe(
    "objective_owner_unavailable",
  )
  const hidden = fake({
    chain: [
      {
        revision: 2,
        snapshot: { ...company, visibility: { organization: false, viewer_ids: [] } },
      },
    ],
  })
  expect(await saveObjective(hidden.context, command, "key", hidden.preparation)).toBe(
    "objective_parent_unavailable",
  )
  const stale = fake({ chain: [{ revision: 3, snapshot: company }] })
  expect(await saveObjective(stale.context, command, "key", stale.preparation)).toBe(
    "objective_parent_unavailable",
  )
  for (const run of [closed, absent, hidden, stale]) expect(run.saved).toEqual([])
})

test("上位をたどって自分に戻る指定と、深すぎる階層を拒否する", async () => {
  const self = { ...company, id: command.id }
  const cycle = fake({
    chain: [
      { revision: 2, snapshot: company },
      { revision: 1, snapshot: self },
    ],
  })
  expect(await saveObjective(cycle.context, command, "key", cycle.preparation)).toBe(
    "objective_parent_cycle",
  )
  const deep = fake({
    chain: Array.from({ length: 5 }, () => ({ revision: 2, snapshot: company })),
  })
  expect(await saveObjective(deep.context, command, "key", deep.preparation)).toBe(
    "objective_hierarchy_too_deep",
  )
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = { ...command, created_by: employeeId, status: "active" as const }
  const replayed = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(await saveObjective(replayed.context, command, "key", replayed.preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveObjective(
      replayed.context,
      { ...command, title: "Other" },
      "key",
      replayed.preparation,
    ),
  ).toBe("idempotency_key_reused")
  expect(replayed.saved).toEqual([])
})
