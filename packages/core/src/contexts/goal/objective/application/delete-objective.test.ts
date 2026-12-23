import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { expect, test } from "vitest"
import { DeleteObjective } from "@open-base/core/goal/objective/application/delete-objective"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective = new ObjectiveEntity({
  version: new ObjectiveChangeValue({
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
  }),
  createdBy: owner,
})

function fake(
  result: { id: string; deleted_revisions: number } | ConflictError = {
    id: objective.id,
    deleted_revisions: 2,
  },
) {
  const deleted: unknown[] = []
  const context = {
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async (id: string) => (id === objective.id ? objective : null),
      delete: async (command: unknown, reader: unknown) => {
        deleted.push({ command, reader })
        return result
      },
    }),
  }
  const values = (employeeId: string) => ({
    viewer: { employeeId, organizationUnitId: null },
    isReferenced: false,
  })
  return { context, values, deleted }
}

test("登録した人でなくても、閲覧できる人は閉じた目標も他の業務の参照が無ければ消せる", async () => {
  const { context, values, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(
    await new DeleteObjective(unitContext, context).execute({ ...command, ...values(viewer) }),
  ).toEqual({
    id: objective.id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([
    {
      command,
      reader: { employeeId: viewer, organizationUnitId: null },
    },
  ])
})

test("閲覧できない人には無い目標と返し、古い版では消さない", async () => {
  const { context, values, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(
    await new DeleteObjective(unitContext, context).execute({
      ...command,
      ...values(crypto.randomUUID()),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_not_found" })
  expect(
    await new DeleteObjective(unitContext, context).execute({
      ...values(owner),
      ...command,
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_revision_conflict" })
  expect(
    await new DeleteObjective(unitContext, context).execute({
      ...values(owner),
      id: crypto.randomUUID(),
      expected_revision: 1,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_not_found" })
  // 閲覧できない目標は、参照が残っていても、残っていることを教えない。
  expect(
    await new DeleteObjective(unitContext, context).execute({
      ...command,
      ...values(crypto.randomUUID()),
      isReferenced: true,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "objective_not_found" })
  expect(deleted).toEqual([])
})

test("上位に置く目標、指標、実績値、他の業務からの参照が残れば参照として断る", async () => {
  const command = { id: objective.id, expected_revision: 2 }
  const used = fake()
  expect(
    await new DeleteObjective(unitContext, used.context).execute({
      ...command,
      ...used.values(owner),
      isReferenced: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_referenced" })
  expect(used.deleted).toEqual([])
  const parent = fake(new ConflictError("catalog_record_referenced"))
  expect(
    await new DeleteObjective(unitContext, parent.context).execute({
      ...command,
      ...parent.values(owner),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_referenced" })
  const { context, values } = fake(new ConflictError("catalog_revision_conflict"))
  expect(
    await new DeleteObjective(unitContext, context).execute({ ...command, ...values(owner) }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_revision_conflict" })
})
