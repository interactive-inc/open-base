import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { expect, test } from "vitest"
import { RecordObjective } from "@open-base/core/goal/objective/application/record-objective"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const employeeId = crypto.randomUUID()
const unit = crypto.randomUUID()
const parentId = crypto.randomUUID()
type Fields = ConstructorParameters<typeof ObjectiveChangeValue>[0]

const command: Fields = {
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
const companyOf = (extra: Partial<Fields> = {}) =>
  new ObjectiveEntity({
    version: new ObjectiveChangeValue({
      ...command,
      id: parentId,
      expected_revision: 1,
      level: "company",
      owner_id: crypto.randomUUID(),
      parent: null,
      visibility: { organization: false, viewer_ids: [employeeId] },
      action: "amend",
      ...extra,
    }),
    createdBy: crypto.randomUUID(),
  })
const company = companyOf()

function fake(state: { replay?: ObjectiveEntity; chain?: ObjectiveEntity[] }) {
  const saved: Array<{ objective: ObjectiveEntity; ancestors: readonly ObjectiveEntity[] }> = []
  const context = {
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      ancestors: async () => state.chain ?? [company],
      save: async (
        objective: ObjectiveEntity,
        _key: string,
        ancestors: readonly ObjectiveEntity[],
      ) => {
        saved.push({ objective, ancestors })
        return { id: objective.id, revision: objective.revision }
      },
    }),
  }
  return { context, saved }
}

const viewer = { employeeId, organizationUnitId: unit }
const present = { isOrganizationActive: true, activeEmployeeIds: new Set([employeeId]) }
test("登録は組織と責任者を確かめ、たどった上位の目標の版を保存に渡す", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordObjective(unitContext, context).execute({
      viewer,
      ...present,
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.ancestors).toMatchObject([{ id: parentId, revision: 2 }])
  expect(saved[0]?.objective.createdBy).toBe(employeeId)
})

test("無い組織、在籍しない責任者、閲覧できないか古い上位の目標は保存しない", async () => {
  const closed = fake({})
  expect(
    await new RecordObjective(unitContext, closed.context).execute({
      viewer,
      ...present,
      isOrganizationActive: false,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_organization_unavailable" })
  const absent = fake({})
  expect(
    await new RecordObjective(unitContext, absent.context).execute({
      viewer,
      ...present,
      activeEmployeeIds: new Set<string>(),
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_owner_unavailable" })
  const hidden = fake({
    chain: [companyOf({ visibility: { organization: false, viewer_ids: [] } })],
  })
  expect(
    await new RecordObjective(unitContext, hidden.context).execute({
      viewer,
      ...present,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_unavailable" })
  const stale = fake({ chain: [companyOf({ expected_revision: 2 })] })
  expect(
    await new RecordObjective(unitContext, stale.context).execute({
      viewer,
      ...present,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_unavailable" })
  for (const run of [closed, absent, hidden, stale]) {
    expect(run.saved).toEqual([])
  }
})

test("上位をたどって自分に戻る指定と、深すぎる階層を拒否する", async () => {
  const self = companyOf({ id: command.id, expected_revision: 0 })
  const cycle = fake({
    chain: [company, self],
  })
  expect(
    await new RecordObjective(unitContext, cycle.context).execute({
      viewer,
      ...present,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_parent_cycle" })
  const deep = fake({
    chain: Array.from({ length: 5 }, () => company),
  })
  expect(
    await new RecordObjective(unitContext, deep.context).execute({
      viewer,
      ...present,
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_hierarchy_too_deep" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const stored = new ObjectiveEntity({
    version: new ObjectiveChangeValue(command),
    createdBy: employeeId,
  })
  // 保存の後に責任者が退職し、上位の目標が見えなくなっても、再送は保存済みの版を返す。
  const replayed = fake({
    replay: stored,
    chain: [],
  })
  expect(
    await new RecordObjective(unitContext, replayed.context).execute({
      viewer,
      ...present,
      activeEmployeeIds: new Set<string>(),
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
      ...present,
      activeEmployeeIds: new Set<string>(),
      ...command,
      title: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})
