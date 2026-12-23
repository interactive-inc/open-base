import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { expect, test } from "vitest"
import { RecordObjectiveIndicator } from "@open-base/core/goal/objective/application/record-objective-indicator"
import type { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective = new ObjectiveEntity({
  version: new ObjectiveChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    level: "company",
    title: "Promote women into management",
    description: "",
    organization_id: crypto.randomUUID(),
    owner_id: owner,
    starts_on: "2027-04-01",
    ends_on: "2030-03-31",
    parent: null,
    visibility: { organization: false, viewer_ids: [viewer] },
    action: "register",
    reason: "Action plan",
  }),
  createdBy: owner,
})
const command: ConstructorParameters<typeof ObjectiveIndicatorValue>[0] = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  objective_id: objective.id,
  name: "Share of women in management",
  definition: "Women among section managers and above",
  unit: "%",
  method: "Headcount on the last day of the fiscal year",
  scale: 1,
  target: "30.0",
  action: "define",
  reason: "Action plan",
}

function fake(found: ObjectiveEntity | null = objective) {
  const saved: Array<{ indicator: ObjectiveIndicatorEntity; viewer: unknown }> = []
  const context = {
    indicatorsRepository: repositoryFake(ObjectiveIndicatorRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (indicator: ObjectiveIndicatorEntity, _key: string, viewer: unknown) => {
        saved.push({ indicator, viewer })
        return { id: indicator.id, revision: 1 }
      },
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => found,
    }),
  }
  return { context, saved }
}

test("指標は目標を管理する人だけが足し、記録する人を保存に渡す", async () => {
  const { context, saved } = fake()
  const as = (employeeId: string) => ({ viewer: { employeeId, organizationUnitId: null } })
  expect(
    await new RecordObjectiveIndicator(unitContext, context).execute({
      ...as(owner),
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.viewer).toEqual(as(owner).viewer)
  expect(
    await new RecordObjectiveIndicator(unitContext, context).execute({
      ...as(viewer),
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_manager_required" })
  expect(
    await new RecordObjectiveIndicator(unitContext, context).execute({
      ...as(crypto.randomUUID()),
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  const closed = fake(
    new ObjectiveEntity({
      version: new ObjectiveChangeValue({ ...objective.version, action: "close" }),
      createdBy: owner,
    }),
  )
  expect(
    await new RecordObjectiveIndicator(unitContext, closed.context).execute({
      ...as(owner),
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_finalized" })
  expect(
    await new RecordObjectiveIndicator(unitContext, fake(null).context).execute({
      ...as(owner),
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  expect(saved).toHaveLength(1)
})
