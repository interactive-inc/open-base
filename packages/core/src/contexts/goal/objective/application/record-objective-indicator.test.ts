import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { type ObjectiveIndicatorCommand } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { expect, test } from "vitest"
import { RecordObjectiveIndicator } from "@open-base/core/goal/objective/application/record-objective-indicator"
import type { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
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
  created_by: owner,
  status: "active",
}
const command: ObjectiveIndicatorCommand = {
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
const guard = fakeWriteEffect({ name: "guard" })

function fake(found: ObjectiveSnapshot | null = objective) {
  const saved: Array<{ indicator: ObjectiveIndicatorEntity; references: readonly unknown[] }> = []
  const context = {
    indicatorsRepository: repositoryFake(ObjectiveIndicatorRepository, {
      load: async () => ({ replay: null, latest: null }),
      save: async (
        indicator: ObjectiveIndicatorEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ indicator, references })
        return { id: indicator.id, revision: 1 }
      },
    }),
    objectivesRepository: repositoryFake(ObjectiveRepository, {
      latest: async () => (found ? { revision: 1, snapshot: found } : null),
      requireManageable: () => guard,
    }),
  }
  return { context, saved }
}

test("指標は目標を管理する人だけが足し、管理できることを同じバッチで確かめる", async () => {
  const { context, saved } = fake()
  const as = (employeeId: string) => ({ viewer: { employeeId, organizationUnitId: null } })
  expect(
    await new RecordObjectiveIndicator(unitContext, { ...context, ...as(owner) }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
  expect(
    await new RecordObjectiveIndicator(unitContext, {
      ...context,
      ...as(viewer),
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_manager_required" })
  expect(
    await new RecordObjectiveIndicator(unitContext, {
      ...context,
      ...as(crypto.randomUUID()),
    }).execute({ ...command, key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  const closed = fake({ ...objective, status: "closed" })
  expect(
    await new RecordObjectiveIndicator(unitContext, {
      ...closed.context,
      ...as(owner),
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_finalized" })
  expect(
    await new RecordObjectiveIndicator(unitContext, {
      ...fake(null).context,
      ...as(owner),
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_unavailable" })
  expect(saved).toHaveLength(1)
})
