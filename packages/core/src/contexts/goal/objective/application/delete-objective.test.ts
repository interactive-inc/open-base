import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { expect, test } from "vitest"
import { DeleteObjective } from "@open-base/core/goal/objective/application/delete-objective"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  level: "company",
  title: "Promote women into management",
  description: "",
  organization_id: crypto.randomUUID(),
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2030-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [viewer] },
  action: "close",
  created_by: owner,
  status: "closed",
}
const unreferenced = fakeWriteEffect({ name: "unreferenced" })

function fake(
  result: { id: string; deleted_revisions: number } | ConflictError = {
    id: objective.id,
    deleted_revisions: 2,
  },
) {
  const deleted: unknown[] = []
  const context = {
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async (id: string) =>
        id === objective.id ? { revision: 2, snapshot: objective } : null,
      delete: async (command: unknown, employeeId: string, references: readonly object[]) => {
        deleted.push({ command, employeeId, references })
        return result
      },
    }),
  }
  const preparation = (employeeId: string) => ({
    viewer: { employeeId, organizationUnitId: null },
    unreferenced: () => [unreferenced],
  })
  return { context, preparation, deleted }
}

test("登録した人か責任者が、閉じた目標も他の業務の参照が無いことを同じバッチで確かめて消せる", async () => {
  const { context, preparation, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(
    await new DeleteObjective(unitContext, { ...context, ...preparation(owner) }).execute(command),
  ).toEqual({
    id: objective.id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([{ command, employeeId: owner, references: [unreferenced] }])
})

test("閲覧できない人には無い目標、閲覧者には管理者が要ると返し、古い版では消さない", async () => {
  const { context, preparation, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(
    await new DeleteObjective(unitContext, {
      ...context,
      ...preparation(crypto.randomUUID()),
    }).execute(command),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_unavailable" })
  expect(
    await new DeleteObjective(unitContext, {
      ...context,
      ...preparation(viewer),
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "objective_manager_required" })
  expect(
    await new DeleteObjective(unitContext, { ...context, ...preparation(owner) }).execute({
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_revision_conflict" })
  expect(
    await new DeleteObjective(unitContext, { ...context, ...preparation(owner) }).execute({
      id: crypto.randomUUID(),
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_unavailable" })
  expect(deleted).toEqual([])
})

test("上位に置く目標、指標、実績値、他の業務からの参照が残れば参照として断る", async () => {
  const command = { id: objective.id, expected_revision: 2 }
  for (const code of ["catalog_record_referenced", "reference_unavailable"]) {
    const { context, preparation } = fake(new ConflictError(code))
    expect(
      await new DeleteObjective(unitContext, {
        ...context,
        ...preparation(owner),
      }).execute(command),
    ).toMatchObject({ constructor: ConflictError, code: "objective_referenced" })
  }
  const { context, preparation } = fake(new ConflictError("catalog_revision_conflict"))
  expect(
    await new DeleteObjective(unitContext, { ...context, ...preparation(owner) }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "objective_revision_conflict" })
})
