import { ConflictError } from "@open-base/core/lib/errors"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { type ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { expect, test } from "vitest"
import { RecordObjective } from "@open-base/core/goal/objective/application/record-objective"
import type {
  ObjectiveEntity,
  ObjectiveSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective.entity"

type ObjectiveAncestor = Readonly<{
  revision: number
  snapshot: ObjectiveSnapshot
}>

const employeeId = crypto.randomUUID()
const unit = crypto.randomUUID()
const parentId = crypto.randomUUID()
const command: Readonly<ObjectiveChangeValue> = {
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
const visible = fakeWriteEffect({ name: "visible" })
const unchanged = fakeWriteEffect({ name: "unchanged" })

function fake(state: {
  replay?: { snapshot: ObjectiveSnapshot; revision: number }
  chain?: ObjectiveAncestor[]
  organization?: boolean
  employees?: boolean
}) {
  const saved: Array<{ objective: ObjectiveEntity; references: readonly unknown[] }> = []
  const checked: string[][] = []
  const context = {
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      ancestors: async () => state.chain ?? [{ revision: 2, snapshot: company }],
      requireVisible: () => visible,
      requireUnchanged: () => unchanged,
      save: async (objective: ObjectiveEntity, _key: string, references: readonly object[]) => {
        saved.push({ objective, references })
        return { id: objective.id, revision: objective.baseRevision + 1 }
      },
    }),
    units: repositoryFake(ReadOrganizationUnits, {
      isActiveOn: async () => state.organization ?? true,
    }),
    employees: repositoryFake(EmployeeDirectory, {
      allActiveOn: async (ids) => {
        checked.push([...ids])
        return state.employees ?? true
      },
    }),
  }
  return { context, saved, checked }
}

const viewer = { employeeId, organizationUnitId: unit }
const today = CalendarDateValue.restore("2027-04-01")
test("登録は組織と責任者を確かめ、上位の目標の閲覧とたどった版を同じバッチに並べる", async () => {
  const { context, saved, checked } = fake({})
  expect(
    await new RecordObjective(unitContext, context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(checked).toEqual([[employeeId]])
  expect(saved[0]?.references).toEqual([visible, unchanged])
  expect(saved[0]?.objective.createdBy).toBe(employeeId)
})

test("無い組織、在籍しない責任者、閲覧できないか古い上位の目標は保存しない", async () => {
  const closed = fake({ organization: false })
  expect(
    await new RecordObjective(unitContext, closed.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_organization_unavailable" })
  const absent = fake({ employees: false })
  expect(
    await new RecordObjective(unitContext, absent.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_owner_unavailable" })
  const hidden = fake({
    chain: [
      {
        revision: 2,
        snapshot: { ...company, visibility: { organization: false, viewer_ids: [] } },
      },
    ],
  })
  expect(
    await new RecordObjective(unitContext, hidden.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_unavailable" })
  const stale = fake({ chain: [{ revision: 3, snapshot: company }] })
  expect(
    await new RecordObjective(unitContext, stale.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_unavailable" })
  for (const run of [closed, absent, hidden, stale]) {
    expect(run.saved).toEqual([])
  }
})

test("上位をたどって自分に戻る指定と、深すぎる階層を拒否する", async () => {
  const self = { ...company, id: command.id }
  const cycle = fake({
    chain: [
      { revision: 2, snapshot: company },
      { revision: 1, snapshot: self },
    ],
  })
  expect(
    await new RecordObjective(unitContext, cycle.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_cycle" })
  const deep = fake({
    chain: Array.from({ length: 5 }, () => ({ revision: 2, snapshot: company })),
  })
  expect(
    await new RecordObjective(unitContext, deep.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_hierarchy_too_deep" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = { ...command, created_by: employeeId, status: "active" as const }
  const replayed = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(
    await new RecordObjective(unitContext, replayed.context).execute({
      viewer,
      today,
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordObjective(unitContext, replayed.context).execute({
      viewer,
      today,
      ...command,
      title: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})
